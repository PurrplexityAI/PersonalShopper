#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7112bfb1416086a89b7d0168429a21938d0f1f7dd5750027394fe8f70cf2e68f/contract';
import startContract from '../../snapshots/7112bfb1416086a89b7d0168429a21938d0f1f7dd5750027394fe8f70cf2e68f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b09eb57a42a4874521e918336609ed0f80424bad6c90d6101b53bdee7b3a4bad/contract';
import endContract from '../../snapshots/b09eb57a42a4874521e918336609ed0f80424bad6c90d6101b53bdee7b3a4bad/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createIndex({
        schema: 'public',
        table: 'feature_usage',
        index: 'feature_usage_billingUserId_createdAt_idx_bcac3c32',
        columns: ['billingUserId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'feature_usage',
        index: 'feature_usage_plan_createdAt_idx_adacb6d8',
        columns: ['plan', 'createdAt'],
      }),
      rawSql({
        id: 'function.public.get_feature_usage_totals',
        label: 'Create SECURITY DEFINER function "public.get_feature_usage_totals"',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'function',
            name: 'get_feature_usage_totals',
          },
        },
        precheck: [
          {
            description: 'ensure function "public.get_feature_usage_totals" does not exist',
            sql: `SELECT NOT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['get_feature_usage_totals'],
          },
        ],
        execute: [
          {
            description: 'create SECURITY DEFINER function "public.get_feature_usage_totals"',
            sql: `CREATE FUNCTION public.get_feature_usage_totals(
              p_billing_user_id text,
              p_household_id uuid,
              p_plan text
            )
            RETURNS TABLE("userUsed" bigint, "globalFreeUsed" bigint)
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = public, pg_temp
            AS $$
            DECLARE
              v_caller_id text := NULLIF(current_setting('app.user_id', true), '');
              v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
              v_user_used bigint := 0;
              v_global_free_used bigint := 0;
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

              IF p_plan IS NULL THEN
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
              ELSE
                SELECT COALESCE(SUM(fu."cost"), 0)::bigint
                INTO v_user_used
                FROM public.feature_usage fu
                WHERE fu."billingUserId" = p_billing_user_id
                  AND fu."plan" = p_plan
                  AND fu."createdAt" >= v_month_start;

                v_global_free_used := 0;
              END IF;

              RETURN QUERY SELECT v_user_used, v_global_free_used;
            END;
            $$`,
          },
          {
            description: 'restrict and grant EXECUTE on "public.get_feature_usage_totals" to "web_app"',
            sql: `REVOKE ALL ON FUNCTION public.get_feature_usage_totals(text, uuid, text) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION public.get_feature_usage_totals(text, uuid, text) TO "web_app"`,
          },
        ],
        postcheck: [
          {
            description: 'verify function "public.get_feature_usage_totals" exists',
            sql: `SELECT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['get_feature_usage_totals'],
          },
        ],
      }),
      rawSql({
        id: 'function.public.consume_feature_quota',
        label: 'Create SECURITY DEFINER function "public.consume_feature_quota"',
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
            description: 'ensure function "public.consume_feature_quota" does not exist',
            sql: `SELECT NOT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['consume_feature_quota'],
          },
        ],
        execute: [
          {
            description: 'create SECURITY DEFINER function "public.consume_feature_quota"',
            sql: `CREATE FUNCTION public.consume_feature_quota(
              p_billing_user_id text,
              p_household_id uuid,
              p_feature text,
              p_cost int4,
              p_free_user_quota int4,
              p_global_free_quota int4,
              p_plan_quotas jsonb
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
                "cost"
              )
              VALUES (
                v_usage_id,
                p_billing_user_id,
                v_caller_id,
                p_household_id,
                v_plan,
                p_feature,
                p_cost
              );

              RETURN QUERY SELECT true, v_usage_id;
            END;
            $$`,
          },
          {
            description: 'restrict and grant EXECUTE on "public.consume_feature_quota" to "web_app"',
            sql: `REVOKE ALL ON FUNCTION public.consume_feature_quota(text, uuid, text, int4, int4, int4, jsonb) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION public.consume_feature_quota(text, uuid, text, int4, int4, int4, jsonb) TO "web_app"`,
          },
        ],
        postcheck: [
          {
            description: 'verify function "public.consume_feature_quota" exists',
            sql: `SELECT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['consume_feature_quota'],
          },
        ],
      }),
      rawSql({
        id: 'function.public.undo_feature_quota',
        label: 'Create SECURITY DEFINER function "public.undo_feature_quota"',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'function',
            name: 'undo_feature_quota',
          },
        },
        precheck: [
          {
            description: 'ensure function "public.undo_feature_quota" does not exist',
            sql: `SELECT NOT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['undo_feature_quota'],
          },
        ],
        execute: [
          {
            description: 'create SECURITY DEFINER function "public.undo_feature_quota"',
            sql: `CREATE FUNCTION public.undo_feature_quota(
              p_usage_id uuid
            )
            RETURNS boolean
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = public, pg_temp
            AS $$
            DECLARE
              v_caller_id text := NULLIF(current_setting('app.user_id', true), '');
              v_deleted_count int4;
            BEGIN
              IF v_caller_id IS NULL THEN
                RAISE EXCEPTION 'Authentication required';
              END IF;

              DELETE FROM public.feature_usage
              WHERE "id" = p_usage_id
                AND "consumingUserId" = v_caller_id;

              GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
              RETURN v_deleted_count > 0;
            END;
            $$`,
          },
          {
            description: 'restrict and grant EXECUTE on "public.undo_feature_quota" to "web_app"',
            sql: `REVOKE ALL ON FUNCTION public.undo_feature_quota(uuid) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION public.undo_feature_quota(uuid) TO "web_app"`,
          },
        ],
        postcheck: [
          {
            description: 'verify function "public.undo_feature_quota" exists',
            sql: `SELECT EXISTS (
              SELECT 1
              FROM pg_proc p
              JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = $1
            ) AS "result"`,
            params: ['undo_feature_quota'],
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
