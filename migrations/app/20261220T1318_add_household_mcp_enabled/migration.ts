#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/d37f2e4926d96bb24d6e44aa2c10f95e4145799092bda01bed266726df020de7/contract';
import startContract from '../../snapshots/d37f2e4926d96bb24d6e44aa2c10f95e4145799092bda01bed266726df020de7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/db0f1c57fb560a602484d5c34f3ffb21f28d16e73f96b142e9c80e99a4125a9f/contract';
import endContract from '../../snapshots/db0f1c57fb560a602484d5c34f3ffb21f28d16e73f96b142e9c80e99a4125a9f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'households',
        column: col('mcpEnabled', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
