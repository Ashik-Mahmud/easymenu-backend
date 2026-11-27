// activity-log.decorator.ts
import { SetMetadata } from '@nestjs/common';
import { LogAction } from '@prisma/client';

export const ACTIVITY_LOG_KEY = 'activity_log_metadata';

export interface ActivityLogRequest {
  params: Record<string, string>;
  user?: {
    id?: string;
    sub?: string;
    hotelId?: string | null;
  };
}

export interface ActivityLogResponse {
  id?: string;
  name?: string;
  phone?: string;
  hotelId?: string | null;
  status?: string;
  isActive?: boolean;
  type?: string;
  title?: string;
  invoiceNumber?: string;
  grandTotal?: number;
  filename?: string;
  userId?: string;
  isAvailable?: boolean;
  isOpenForOrdering?: boolean;
  data?: ActivityLogResponse;
  user?: ActivityLogResponse;
  hotel?: ActivityLogResponse;
  payment?: ActivityLogResponse;
}

export interface ActivityLogOptions {
  action: LogAction;
  entityType: string;
  details:
    | string
    | ((
        req: ActivityLogRequest,
        res: ActivityLogResponse | null | undefined,
      ) => string);
  recordId?:
    | string
    | ((
        req: ActivityLogRequest,
        res: ActivityLogResponse | null | undefined,
      ) => string | null | undefined);
}

export const LogActivity = (options: ActivityLogOptions) =>
  SetMetadata(ACTIVITY_LOG_KEY, options);
