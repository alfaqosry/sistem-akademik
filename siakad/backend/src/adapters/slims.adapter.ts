import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SlimsMode } from '../siakad.types';

export interface SlimsClearanceResult {
  nim: string;
  purpose: 'CUTI' | 'PINDAH' | 'YUDISIUM';
  isCleared: boolean;
  unreturnedBooksCount: number;
  unpaidFinesAmount: number;
  checkedAtIso: string;
  mode: SlimsMode;
}

@Injectable()
export class SlimsAdapter {
  private readonly mode: SlimsMode = (process.env.SLIMS_MODE as SlimsMode) ?? 'MOCK';
  private readonly mockOverrides = new Map<
    string,
    { unreturnedBooksCount: number; unpaidFinesAmount: number }
  >();

  getMode(): SlimsMode {
    return this.mode;
  }

  setMockStatus(nim: string, unreturnedBooksCount: number, unpaidFinesAmount: number): void {
    this.mockOverrides.set(nim, { unreturnedBooksCount, unpaidFinesAmount });
  }

  async checkClearance(
    nim: string,
    purpose: SlimsClearanceResult['purpose'],
  ): Promise<SlimsClearanceResult> {
    if (this.mode === 'REST_PLUGIN') {
      const baseUrl = (process.env.SLIMS_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
      const url = `${baseUrl}/api/v1/clearance?nim=${encodeURIComponent(nim)}&purpose=${encodeURIComponent(purpose)}`;
      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          isCleared: boolean;
          unreturnedBooksCount?: number;
          unpaidFinesAmount?: number;
        };
        return {
          nim,
          purpose,
          isCleared: Boolean(data.isCleared),
          unreturnedBooksCount: data.unreturnedBooksCount ?? 0,
          unpaidFinesAmount: data.unpaidFinesAmount ?? 0,
          checkedAtIso: new Date().toISOString(),
          mode: 'REST_PLUGIN',
        };
      } catch (error) {
        throw new ServiceUnavailableException(
          `Gagal memeriksa bebas pustaka SLiMS (${url}): ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }

    const override = this.mockOverrides.get(nim);
    const blockedEnv = (process.env.SLIMS_MOCK_BLOCKED_NIMS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const unreturnedBooksCount = override?.unreturnedBooksCount ?? (blockedEnv.includes(nim) ? 1 : 0);
    const unpaidFinesAmount = override?.unpaidFinesAmount ?? (blockedEnv.includes(nim) ? 15000 : 0);

    return {
      nim,
      purpose,
      isCleared: unreturnedBooksCount === 0 && unpaidFinesAmount === 0,
      unreturnedBooksCount,
      unpaidFinesAmount,
      checkedAtIso: new Date().toISOString(),
      mode: 'MOCK',
    };
  }
}
