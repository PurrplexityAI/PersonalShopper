#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8149f69b1fc865461c49bbbd1cc871ad7d6a18f73ff7fa94b6b64f90764dfc58/contract';
import endContract from '../../snapshots/8149f69b1fc865461c49bbbd1cc871ad7d6a18f73ff7fa94b6b64f90764dfc58/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9a130817961425786239dc29837c13c0437fedeeb8a32cc8cf94f09deed0fa44/contract';
import startContract from '../../snapshots/9a130817961425786239dc29837c13c0437fedeeb8a32cc8cf94f09deed0fa44/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'role.web_app.create',
        label: 'Create role "web_app"',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'dependency',
            name: 'web_app',
          },
        },
        precheck: [
          {
            description: 'ensure role "web_app" does not exist',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS "result"',
            params: ['web_app'],
          },
        ],
        execute: [
          {
            description: 'create role "web_app"',
            sql: 'CREATE ROLE "web_app"',
          },
        ],
        postcheck: [
          {
            description: 'verify role "web_app" exists',
            sql: 'SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS "result"',
            params: ['web_app'],
          },
        ],
      }),
      rawSql({
        id: 'role.web_app.grant_dml',
        label: 'Grant public DML privileges to "web_app"',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'dependency',
            name: 'web_app_dml_grants',
          },
        },
        precheck: [
          {
            description: 'ensure role "web_app" exists',
            sql: 'SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS "result"',
            params: ['web_app'],
          },
        ],
        execute: [
          {
            description: 'grant USAGE on schema "public" to "web_app"',
            sql: 'GRANT USAGE ON SCHEMA "public" TO "web_app"',
          },
          {
            description: 'grant DML privileges on existing public tables to "web_app"',
            sql: 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "public" TO "web_app"',
          },
          {
            description: 'grant default DML privileges on future public tables to "web_app"',
            sql: 'ALTER DEFAULT PRIVILEGES IN SCHEMA "public" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "web_app"',
          },
        ],
        postcheck: [
          {
            description: 'verify "web_app" has schema usage, table DML, and default DML privileges',
            sql: `SELECT (
              has_schema_privilege('web_app', 'public', 'USAGE')
              AND COALESCE((
                SELECT bool_and(has_table_privilege('web_app', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
              ), true)
              AND EXISTS (
                SELECT 1
                FROM pg_default_acl d
                JOIN pg_namespace n ON n.oid = d.defaclnamespace
                WHERE n.nspname = 'public'
                  AND d.defaclobjtype = 'r'
                  AND d.defaclacl::text LIKE '%web_app=%'
              )
            ) AS "result"`,
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
