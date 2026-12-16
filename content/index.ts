import type { Prompt } from '../shared/types';
import { BLUFF_PROMPTS } from './bluff';
import { WIT_PROMPTS } from './wit';

export const PROMPTS: Prompt[] = [...BLUFF_PROMPTS, ...WIT_PROMPTS];

export { BLUFF_PROMPTS, WIT_PROMPTS };
