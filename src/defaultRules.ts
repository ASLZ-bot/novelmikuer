import { ReplaceRule } from './components/types';
import antiTheftScript from './rules/antiTheftCleaner.js?raw';

export const DEFAULT_RULES: ReplaceRule[] = [
  {
    id: 1700000000001,
    name: "NovelMikuer 防盗群号净化",
    group: "防盗清洗",
    pattern: "(?s).*",
    replacement: `@js:\n${antiTheftScript}`,
    isRegex: true,
    isEnabled: true,
    order: 0
  }
];
