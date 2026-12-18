#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b09eb57a42a4874521e918336609ed0f80424bad6c90d6101b53bdee7b3a4bad/contract';
import startContract from '../../snapshots/b09eb57a42a4874521e918336609ed0f80424bad6c90d6101b53bdee7b3a4bad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d37f2e4926d96bb24d6e44aa2c10f95e4145799092bda01bed266726df020de7/contract';
import endContract from '../../snapshots/d37f2e4926d96bb24d6e44aa2c10f95e4145799092bda01bed266726df020de7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'feature_usage',
        column: col('quantity', 'int4', {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      rawSql({
        id: 'function.public.consume_feature_quota.v2',
        label: 'Update SECURITY DEFINER function "public.consume_feature_quota" with p_quantity',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'function',
            name: 'consume_feature_quota',
          },
        },
        precheck: [
          {
            description: 'ensure column "quantity" exists on "public.feature_usage"',
            sql: `SELECT EXISTS (
              SELECT 1
              FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'feature_usage' AND column_name = 'quantity'
            ) AS "result"`,
          },
        ],
        execute: [
          {
            description: 'drop previous 7-argument "public.consume_feature_quota"',
            sql: `DROP FUNCTION IF EXISTS public.consume_feature_quota(text, uuid, text, int4, int4, int4, jsonb)`,
          },
          {
            description: 'create 8-argument SECURITY DEFINER function "public.consume_feature_quota"',
            sql: `CREATE FUNCTION public.consume_feature_quota(
              p_billing_user_id text,
              p_household_id uuid,
              p_feature text,
              p_cost int4,
              p_free_user_quota int4,
              p_global_free_quota int4,
              p_plan_quotas jsonb,
              p_quantity int4 DEFAULT 1
            )
            RETURNS TABLE("success" boolean, "usageId" uuid)
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = public, pg_temp
            AS $$
            DECLARE
              v_caller_id text := NULLIF(current_setting('app.user_id', true), '');
              v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
              v_plan text;
              v_plan_quota int4;
              v_user_used bigint := 0;
              v_global_free_used bigint := 0;
              v_usage_id uuid;
            BEGIN
              IF v_caller_id IS NULL THEN
                RAISE EXCEPTION 'Authentication required';
              END IF;

              IF p_household_id IS NULL THEN
                IF p_billing_user_id <> v_caller_id THEN
                  RAISE EXCEPTION 'Unauthorized billing scope';
                END IF;
              ELSE
                IF NOT EXISTS (
                  SELECT 1
                  FROM public.households h
                  JOIN public.household_members hm ON hm."householdId" = h.id
                  WHERE h.id = p_household_id
                    AND h."ownerId" = p_billing_user_id
                    AND hm."userId" = v_caller_id
                ) THEN
                  RAISE EXCEPTION 'Unauthorized household billing scope';
                END IF;
              END IF;

              INSERT INTO public.subscriptions ("userId")
              VALUES (p_billing_user_id)
              ON CONFLICT ("userId") DO NOTHING;

              SELECT s."plan"
              INTO v_plan
              FROM public.subscriptions s
              WHERE s."userId" = p_billing_user_id;

              IF v_plan IS NULL THEN
                PERFORM pg_advisory_xact_lock(hashtext('feature_quota:free:global'));

                SELECT COALESCE(SUM(fu."cost"), 0)::bigint
                INTO v_user_used
                FROM public.feature_usage fu
                WHERE fu."billingUserId" = p_billing_user_id
                  AND fu."plan" IS NULL
                  AND fu."createdAt" >= v_month_start;

                SELECT COALESCE(SUM(fu."cost"), 0)::bigint
                INTO v_global_free_used
                FROM public.feature_usage fu
                WHERE fu."plan" IS NULL
                  AND fu."createdAt" >= v_month_start;

                IF (v_user_used + p_cost) > p_free_user_quota
                   OR (v_global_free_used + p_cost) > p_global_free_quota THEN
                  RETURN QUERY SELECT false, NULL::uuid;
                  RETURN;
                END IF;
              ELSE
                PERFORM pg_advisory_xact_lock(hashtext('feature_quota:plan:' || p_billing_user_id || ':' || v_plan));

                v_plan_quota := COALESCE((p_plan_quotas ->> v_plan)::int4, 0);

                SELECT COALESCE(SUM(fu."cost"), 0)::bigint
                INTO v_user_used
                FROM public.feature_usage fu
                WHERE fu."billingUserId" = p_billing_user_id
                  AND fu."plan" = v_plan
                  AND fu."createdAt" >= v_month_start;

                IF (v_user_used + p_cost) > v_plan_quota THEN
                  RETURN QUERY SELECT false, NULL::uuid;
                  RETURN;
                END IF;
              END IF;

              v_usage_id := gen_random_uuid();
              INSERT INTO public.feature_usage (
                "id",
                "billingUserId",
                "consumingUserId",
                "householdId",
                "plan",
                "feature",
                "cost",
                "quantity"
              )
              VALUES (
                v_usage_id,
                p_billing_user_id,
                v_caller_id,
                p_household_id,
                v_plan,
                p_feature,
                p_cost,
                GREATEST(1, COALESCE(p_quantity, 1))
              );

              RETURN QUERY SELECT true, v_usage_id;
            END;
            $$`,
          },
          {
            description: 'restrict and grant EXECUTE on 8-argument "public.consume_feature_quota" to "web_app"',
            sql: `REVOKE ALL ON FUNCTION public.consume_feature_quota(text, uuid, text, int4, int4, int4, jsonb, int4) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION public.consume_feature_quota(text, uuid, text, int4, int4, int4, jsonb, int4) TO "web_app"`,
          },
        ],
        postcheck: [
          {
            description: 'verify 8-argument function "public.consume_feature_quota" exists',
            sql: `SELECT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1 AND p.pronargs = 8
            ) AS "result"`,
            params: ['consume_feature_quota'],
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
