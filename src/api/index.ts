/**
 * Centralized API exports
 *
 * Import APIs like this:
 * import { testsApi, favoritesApi, ordersApi, functionsApi } from '@/api';
 */

export { testsApi } from "./supabase/tests.api";
export { favoritesApi } from "./supabase/favorites.api";
export { ordersApi } from "./supabase/orders.api";
export { usersApi } from "./supabase/users.api";
export { savedProvidersApi } from "./supabase/savedProviders.api";

// Re-export commonly used function helpers
export type { Favorite } from "./supabase/favorites.api";
export type { Order } from "./supabase/orders.api";
export type { UserProfileUpdate } from "./supabase/users.api";
