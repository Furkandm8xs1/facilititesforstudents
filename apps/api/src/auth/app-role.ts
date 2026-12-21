export const APP_ROLES = [
  'portal_user',
  'platform_admin',
  'canteen_manager',
  'canteen_operator',
  'kitchen_manager',
  'kitchen_operator',
  'laundry_manager',
  'laundry_operator',
  'tea_cafe_attendant',
  'wallet_cashier',
] as const;

export type AppRole = (typeof APP_ROLES)[number];
