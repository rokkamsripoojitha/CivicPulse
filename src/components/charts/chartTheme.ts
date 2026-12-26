import { useTheme } from '@/contexts/ThemeContext';

export interface ChartThemeTokens {
  isDark: boolean;
  gridStroke: string;
  tickColor: string;
  tooltipStyle: {
    backgroundColor: string;
    borderColor: string;
    color: string;
    borderRadius: number;
    fontSize: number;
    boxShadow: string;
  };
  legendStyle: {
    fontSize: number;
    color: string;
  };
}

/** Shared Recharts theme tokens so charts remain crisp in both light and dark mode. */
export function useChartTheme(): ChartThemeTokens {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  return {
    isDark,
    gridStroke: isDark ? '#1e293b' : '#e2e8f0',
    tickColor,
    tooltipStyle: {
      backgroundColor: isDark ? '#0f172a' : '#ffffff',
      borderColor: isDark ? '#334155' : '#e2e8f0',
      color: isDark ? '#f1f5f9' : '#0f172a',
      borderRadius: 12,
      fontSize: 12,
      boxShadow: isDark
        ? '0 10px 25px rgba(2, 6, 23, 0.5)'
        : '0 8px 20px rgba(15, 23, 42, 0.08)',
    },
    legendStyle: {
      fontSize: 11,
      color: tickColor,
    },
  };
}
