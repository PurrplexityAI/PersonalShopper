#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7ccf273233bf983744070bb5782d5a32fffa422307adb93f5b1a5a074610cfd3/contract';
import startContract from '../../snapshots/7ccf273233bf983744070bb5782d5a32fffa422307adb93f5b1a5a074610cfd3/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cc8c8c10ce0241bd5dfec44327fc47307a402281da187a2d1e701de181946b90/contract';
import endContract from '../../snapshots/cc8c8c10ce0241bd5dfec44327fc47307a402281da187a2d1e701de181946b90/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'pantry_items', column: 'category' }),
      this.addColumn({
        schema: 'public',
        table: 'pantry_items',
        column: col('aisle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
