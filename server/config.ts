import crypto from 'node:crypto';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';

loadEnv({
  path: [path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), '.env')],
  quiet: true,
});

const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function getEnvConfig() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    '';
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  const adminRaw = [process.env.ADMIN_EMAILS || '', process.env.OPERATOR_EMAILS || '']
    .filter(Boolean)
    .join(',');

  const adminEmails = new Set(
    adminRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

  // If no ADMIN_EMAILS configured in local preview, allow admin@kdroid.ag for local demo testing
  if (adminEmails.size === 0 && (!supabaseUrl || !supabaseServiceKey)) {
    adminEmails.add('admin@kdroid.ag');
  }

  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    hasSupabase: Boolean(supabaseUrl && supabaseAnonKey && supabaseServiceKey),
    adminEmails,
    cropName: process.env.CROP_NAME || 'tomato',
    robotId: process.env.ROBOT_ID || 'kdroid-1',
    farmId: process.env.FARM_ID || 'farm-1',
    aiProvider: (process.env.AI_PROVIDER || 'openai-compatible').toLowerCase(),
    llmBaseUrl: process.env.LLM_BASE_URL || '',
    llmApiKey: process.env.LLM_API_KEY || '',
    llmModel: process.env.LLM_MODEL || 'gpt-4o-mini',
    cyberwaveApiKey: process.env.CYBERWAVE_API_KEY || '',
    cyberwaveModelUuid:
      process.env.CYBERWAVE_MODEL_UUID || 'b46f01c6-be38-4936-806b-cf398329e96c',
    sessionSecret: process.env.SESSION_SECRET || FALLBACK_SESSION_SECRET,
  };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const { adminEmails } = getEnvConfig();
  return adminEmails.has(email.trim().toLowerCase());
}
