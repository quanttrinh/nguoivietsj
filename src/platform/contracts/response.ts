/** Shared JSON API response contract for event-engine and admin endpoints. */

export interface ApiIssue {
  code: string;
  message?: string | undefined;
  path?: string | undefined;
  ref?: string | undefined;
}

interface ApiError {
  code: string;
  message: string;
  fields?: string[] | undefined;
  issues?: ApiIssue[] | undefined;
}

export interface ApiPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Cursor-based pagination used by views that do not expose an exact total. */
interface ApiKeysetPagination {
  pageSize: number;
  hasNext: boolean;
  hasPrev: boolean;
  nextCursor: string | null;
  prevCursor: string | null;
}

export interface ApiMeta {
  warnings?: ApiIssue[] | undefined;
  pagination?: ApiPagination | undefined;
  keyset?: ApiKeysetPagination | undefined;
}

/** Meta contract for endpoints that always report an exact-page pagination block. */
export interface ApiPaginatedMeta extends ApiMeta {
  pagination: ApiPagination;
}

/** Meta contract for endpoints that always report cursor pagination. */
export interface ApiKeysetMeta extends ApiMeta {
  keyset: ApiKeysetPagination;
}

export type ApiResponse<TData> =
  | {
      status: "success";
      data: TData;
      error: null;
      meta: ApiMeta;
    }
  | {
      status: "error";
      data: null;
      error: ApiError;
      meta: ApiMeta;
    };
