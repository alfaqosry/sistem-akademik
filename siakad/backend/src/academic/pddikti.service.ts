import { Injectable, Optional } from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import {
  AcademicLifecyclePgRepository,
  PddiktiQueueItem,
} from './academic-lifecycle.pg.repository';

@Injectable()
export class PddiktiService {
  private readonly memoryQueue: PddiktiQueueItem[] = [];

  constructor(
    private readonly hrisRestClient: HrisRestClient,
    @Optional() private readonly pgRepo?: AcademicLifecyclePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async enqueueMemoryItem(item: Omit<PddiktiQueueItem, 'id' | 'syncStatus' | 'errorMessage' | 'lastSyncedAtIso'>): Promise<PddiktiQueueItem> {
    const existing = this.memoryQueue.find(
      (q) =>
        q.semesterCode === item.semesterCode &&
        q.entityType === item.entityType &&
        q.entityId === item.entityId &&
        q.checkpoint === item.checkpoint,
    );
    if (existing) {
      existing.payload = item.payload;
      existing.syncStatus = 'QUEUED';
      existing.errorMessage = null;
      existing.lastSyncedAtIso = null;
      return existing;
    }
    const created: PddiktiQueueItem = {
      id: `mem-pddikti-${this.memoryQueue.length + 1}`,
      ...item,
      syncStatus: 'QUEUED',
      errorMessage: null,
      lastSyncedAtIso: null,
    };
    this.memoryQueue.push(created);
    return created;
  }

  async listQueue(semesterCode?: string): Promise<PddiktiQueueItem[]> {
    if (this.usePg()) {
      return this.pgRepo!.listPddiktiQueue(semesterCode);
    }
    return semesterCode
      ? this.memoryQueue.filter((q) => q.semesterCode === semesterCode)
      : this.memoryQueue;
  }

  async syncQueue(
    operatorEmployeeId: string,
    semesterCode?: string,
  ): Promise<{
    syncedCount: number;
    errorCount: number;
    items: PddiktiQueueItem[];
  }> {
    await this.hrisRestClient.verifyEmployeeRole(operatorEmployeeId, [
      'KAPRODI',
      'ADMIN_AKADEMIK',
      'REKTORAT',
      'DOSEN',
    ]);

    if (this.usePg()) {
      return this.pgRepo!.syncPddiktiQueue(semesterCode);
    }

    let syncedCount = 0;
    let errorCount = 0;
    for (const item of this.memoryQueue) {
      if (semesterCode && item.semesterCode !== semesterCode) continue;
      if (item.syncStatus === 'SYNCED') continue;

      const nik = typeof item.payload.nik === 'string' ? item.payload.nik : undefined;
      const mother =
        typeof item.payload.motherMaidenName === 'string'
          ? item.payload.motherMaidenName
          : undefined;

      if (nik !== undefined && (nik.length !== 16 || !mother?.trim())) {
        item.syncStatus = 'ERROR';
        item.errorMessage =
          'Data PDDikti belum valid (NIK wajib 16 digit & nama ibu kandung wajib diisi)';
        errorCount += 1;
      } else {
        item.syncStatus = 'SYNCED';
        item.errorMessage = null;
        item.lastSyncedAtIso = new Date().toISOString();
        syncedCount += 1;
      }
    }

    return {
      syncedCount,
      errorCount,
      items: await this.listQueue(semesterCode),
    };
  }
}
