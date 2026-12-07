import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export const colors = {
  // Page: a soft blue-to-pink wash (see components/backdrop.tsx); screens are transparent on it.
  page: 'transparent',
  pageBase: '#eef0f8',
  bg: '#f2f4f9', // inputs, chips and quiet fills
  surface: '#ffffff',
  glass: 'rgba(255, 255, 255, 0.62)', // big panels sitting on the wash
  line: '#e4e7ef',
  lineSoft: '#eef0f5',
  fg: '#15171c',
  body: '#474c58',
  muted: '#5d6472',
  chip: '#f0f2f7',
  accent: '#0e7a6c',
  accentDark: '#0b6458',
  accentSoft: '#dcf1ec',
  danger: '#b4412b',
  dangerSoft: '#fbe4de',
  warn: '#8a5d00',
  warnSoft: '#f8eed5',
} as const;

export const radius = { sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

/** Soft, wide shadows: cards float on the wash instead of sitting in boxes. */
export const shadow = {
  card: { shadowColor: '#3b4763', shadowOpacity: 0.07, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  panel: { shadowColor: '#3b4763', shadowOpacity: 0.06, shadowRadius: 40, shadowOffset: { width: 0, height: 16 }, elevation: 1 },
} as const;

export const fonts = {
  // System fonts for now; swap for Sora / IBM Plex Sans with expo-font when branding lands.
  display: undefined,
  body: undefined,
} as const;

export type AgentKey = 'task' | 'notification' | 'weather' | 'email' | 'news' | 'travel' | 'health';

export type AgentMeta = {
  title: string;
  short: string;
  icon: IconName;
  color: string;
  soft: string;
  href: Href;
};

export const AGENTS: Record<AgentKey, AgentMeta> = {
  task: { title: 'Task Agent', short: 'Tasks', icon: 'checkbox-outline', color: '#0b6458', soft: '#d6efea', href: '/tasks' },
  notification: { title: 'Notification Agent', short: 'Alerts', icon: 'notifications-outline', color: '#7a5400', soft: '#f6ebcf', href: '/alerts' },
  weather: { title: 'Weather Agent', short: 'Weather', icon: 'rainy-outline', color: '#2a5a80', soft: '#dde9f3', href: '/weather' },
  email: { title: 'Email Agent', short: 'Email', icon: 'mail-outline', color: '#5d4291', soft: '#ebe4f5', href: '/email' },
  news: { title: 'News Agent', short: 'News', icon: 'newspaper-outline', color: '#84402a', soft: '#f5e3dc', href: '/news' },
  travel: { title: 'Travel Agent', short: 'Travel', icon: 'airplane-outline', color: '#3f6a20', soft: '#e2eed8', href: '/travel' },
  health: { title: 'Health Agent', short: 'Health', icon: 'heart-outline', color: '#a3324f', soft: '#f7e1e7', href: '/health' },
};

export const AGENT_ORDER: AgentKey[] = ['task', 'notification', 'weather', 'email', 'news', 'travel', 'health'];
