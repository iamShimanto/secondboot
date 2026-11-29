import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import type { ApiResponse } from "@/lib/types";

/**
 * Backend CSRF is double-submit: any GET issues the non-HttpOnly `sb_csrf`
 * cookie; mutations must echo its value as `X-CSRF-Token`.
 */
const rawBaseQuery = fetchBaseQuery({
  baseUrl: "/api/v1",
  credentials: "include",
  prepareHeaders: (headers) => {
    if (typeof document !== "undefined") {
      const match = document.cookie.match(/(?:^|; )sb_csrf=([^;]*)/);
      if (match?.[1]) headers.set("X-CSRF-Token", decodeURIComponent(match[1]));
    }
    return headers;
  },
});

const baseQueryWithCsrf: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> =
  async (args, api, extraOptions) => rawBaseQuery(args, api, extraOptions);

/**
 * Generic RTK Query slice. The backend (Express) is the single source of
 * truth; the frontend never invents data. Endpoints are addressed by path so
 * admin/account/public modules share one cache with tag invalidation.
 * Base is same-origin /api/v1 (Next rewrites to the Express backend).
 */
export interface ListArgs {
  path: string;
  params?: Record<string, string | number | boolean | undefined>;
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
  filters?: Record<string, string | undefined>;
}

export interface OneArgs {
  path: string;
}

export const api = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithCsrf,
  tagTypes: [
    "Catalog",
    "Cart",
    "Orders",
    "Account",
    "Wishlist",
    "Admin",
    "Content",
  ],
  endpoints: (builder) => ({
    getList: builder.query<ApiResponse<unknown[]>, ListArgs>({
      query: ({ path, params, page, limit, search, sort, filters }) => {
        // A path may already carry a query string (e.g. `/catalog/search?q=A54`
        // or `/catalog/products?condition=new`). Parse it first, then let the
        // explicitly computed params win, and send ONE merged query string:
        // a duplicated key reaches the backend as an array and 422s (live
        // BUG-1: `?q=A54&page=1&limit=24&q=A54`), and the same latent
        // duplication hit `condition` on /new-arrivals etc. once the filter
        // dropdown added the key the endpoint had baked in.
        const qi = path.indexOf("?");
        const base = qi === -1 ? path : path.slice(0, qi);
        const q: Record<string, string> = {};
        if (qi !== -1) {
          for (const [k, v] of new URLSearchParams(path.slice(qi + 1))) q[k] = v;
        }
        if (params)
          for (const [k, v] of Object.entries(params))
            if (v !== undefined) q[k] = String(v);
        if (page !== undefined) q.page = String(page);
        if (limit !== undefined) q.limit = String(limit);
        if (search) q.search = search;
        if (sort) q.sort = sort;
        if (filters)
          for (const [k, v] of Object.entries(filters))
            if (v) q[k] = v;
        return { url: base, params: q };
      },
      providesTags: (result, _err, arg) => [
        { type: "Catalog", id: arg.path },
        { type: "Admin", id: arg.path },
      ],
    }),
    getOne: builder.query<ApiResponse<unknown>, OneArgs>({
      query: ({ path }) => path,
      providesTags: (_r, _e, arg) => [{ type: "Catalog", id: arg.path }],
    }),
    getMe: builder.query<ApiResponse<import("@/lib/types").Me>, void>({
      query: () => "/auth/me",
      providesTags: ["Account"],
    }),
    login: builder.mutation<
      ApiResponse<{ mfaRequired?: boolean }>,
      { email: string; password: string }
    >({
      query: (body) => ({ url: "/auth/login", method: "POST", body }),
      invalidatesTags: ["Account", "Cart"],
    }),
    register: builder.mutation<
      ApiResponse<unknown>,
      { fullName: string; email: string; phone: string; password: string }
    >({
      query: (body) => ({ url: "/auth/register", method: "POST", body }),
    }),
    logout: builder.mutation<ApiResponse<unknown>, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
      invalidatesTags: ["Account", "Cart"],
    }),
    addCartItem: builder.mutation<
      ApiResponse<unknown>,
      { listingId: string; quantity: number }
    >({
      query: (body) => ({ url: "/cart/items", method: "POST", body }),
      invalidatesTags: ["Cart"],
    }),
    updateCartItem: builder.mutation<
      ApiResponse<unknown>,
      { id: string; quantity: number }
    >({
      query: ({ id, quantity }) => ({
        url: `/cart/items/${id}`,
        method: "PATCH",
        body: { quantity },
      }),
      invalidatesTags: ["Cart"],
    }),
    removeCartItem: builder.mutation<ApiResponse<unknown>, string>({
      query: (id) => ({ url: `/cart/items/${id}`, method: "DELETE" }),
      invalidatesTags: ["Cart"],
    }),
    applyCoupon: builder.mutation<ApiResponse<unknown>, { code: string }>({
      query: (body) => ({ url: "/cart/coupon", method: "POST", body }),
      invalidatesTags: ["Cart"],
    }),
    createQuote: builder.mutation<
      ApiResponse<unknown>,
      Record<string, unknown>
    >({
      query: (body) => ({ url: "/checkout/quote", method: "POST", body }),
    }),
    createOrder: builder.mutation<
      ApiResponse<{ orderNumber?: string; id?: string }>,
      { body: Record<string, unknown>; idempotencyKey: string }
    >({
      query: ({ body, idempotencyKey }) => ({
        url: "/checkout/orders",
        method: "POST",
        body,
        headers: { "Idempotency-Key": idempotencyKey },
      }),
      invalidatesTags: ["Cart", "Orders"],
    }),
    submitContact: builder.mutation<
      ApiResponse<unknown>,
      { name: string; email: string; phone?: string; subject: string; message: string }
    >({
      query: (body) => ({ url: "/content/contact", method: "POST", body }),
    }),
    mutate: builder.mutation<
      ApiResponse<unknown>,
      { path: string; method: "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; version?: number }
    >({
      query: ({ path, method, body, version }) => ({
        url: path,
        method,
        body,
        headers:
          version !== undefined ? { "If-Match": String(version) } : undefined,
      }),
      invalidatesTags: ["Catalog", "Admin", "Orders", "Account", "Content"],
    }),
  }),
});

export const {
  useGetListQuery,
  useGetOneQuery,
  useLazyGetOneQuery,
  useGetMeQuery,
  useLoginMutation,
  useRegisterMutation,
  useLogoutMutation,
  useAddCartItemMutation,
  useUpdateCartItemMutation,
  useRemoveCartItemMutation,
  useApplyCouponMutation,
  useCreateQuoteMutation,
  useCreateOrderMutation,
  useSubmitContactMutation,
  useMutateMutation,
} = api;
