import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { api } from "@/services/api";

export interface CompareEntry {
  slug: string;
  name: string;
  categorySlug?: string;
}

export interface LocalCartItem {
  listingId: string;
  slug: string;
  name: string;
  priceMinor: number;
  quantity: number;
  imageUrl?: string;
  condition?: string;
}

const compareSlice = createSlice({
  name: "compare",
  initialState: [] as CompareEntry[],
  reducers: {
    toggleCompare(state, action: PayloadAction<CompareEntry>) {
      const i = state.findIndex((c) => c.slug === action.payload.slug);
      if (i >= 0) state.splice(i, 1);
      else if (state.length < 4) state.push(action.payload);
    },
    clearCompare() {
      return [];
    },
  },
});

const localCartSlice = createSlice({
  name: "localCart",
  initialState: [] as LocalCartItem[],
  reducers: {
    addLocalItem(state, action: PayloadAction<LocalCartItem>) {
      const ex = state.find((i) => i.listingId === action.payload.listingId);
      if (ex) ex.quantity += action.payload.quantity;
      else state.push(action.payload);
    },
    setLocalQty(
      state,
      action: PayloadAction<{ listingId: string; quantity: number }>,
    ) {
      const ex = state.find((i) => i.listingId === action.payload.listingId);
      if (ex) {
        if (action.payload.quantity <= 0)
          return state.filter((i) => i.listingId !== action.payload.listingId);
        ex.quantity = action.payload.quantity;
      }
    },
    removeLocalItem(state, action: PayloadAction<string>) {
      return state.filter((i) => i.listingId !== action.payload);
    },
    clearLocalCart() {
      return [];
    },
  },
});

const recentSlice = createSlice({
  name: "recentlyViewed",
  initialState: [] as { slug: string; name: string; viewedAt: string }[],
  reducers: {
    pushRecent(state, action: PayloadAction<{ slug: string; name: string }>) {
      const rest = state.filter((r) => r.slug !== action.payload.slug);
      return [
        { ...action.payload, viewedAt: new Date().toISOString() },
        ...rest,
      ].slice(0, 20);
    },
    clearRecent() {
      return [];
    },
  },
});

export const { toggleCompare, clearCompare } = compareSlice.actions;
export const { addLocalItem, setLocalQty, removeLocalItem, clearLocalCart } =
  localCartSlice.actions;
export const { pushRecent, clearRecent } = recentSlice.actions;

export function makeStore() {
  return configureStore({
    reducer: {
      [api.reducerPath]: api.reducer,
      compare: compareSlice.reducer,
      localCart: localCartSlice.reducer,
      recentlyViewed: recentSlice.reducer,
    },
    middleware: (g) => g().concat(api.middleware),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
