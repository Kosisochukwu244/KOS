import path from 'node:path';
import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

config({
  path: [path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), '.env')],
  quiet: true,
});

async function main() {
  if (!process.argv.includes('--demo')) {
    console.error('Refusing to seed without --demo flag. Usage: npm run seed -- --demo');
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

  console.log('Cleaning prior gv-% demo records only...');
  const { error: delErr } = await supabase
    .from('scout_records')
    .delete()
    .like('capture_id', 'gv-%');
  if (delErr) {
    throw delErr;
  }

  const { data: existingFarms } = await supabase.from('farms').select('*').limit(1);
  const { data: existingRobots } = await supabase.from('robots').select('*').limit(1);
  const existingFarm = (existingFarms?.[0] as Record<string, unknown> | undefined) ?? null;
  const existingRobot = (existingRobots?.[0] as Record<string, unknown> | undefined) ?? null;

  const farmId = String(existingFarm?.farm_id ?? existingFarm?.id ?? 'farm-1');
  const robotId = String(existingRobot?.robot_id ?? existingRobot?.id ?? 'kdroid-1');

  if (!existingFarm) {
    await supabase.from('farms').upsert(
      {
        farm_id: farmId,
        name: 'Demo Tomato Block A',
        crop_type: 'tomato',
        rows_count: 6,
        plants_per_row: 10,
      },
      { onConflict: 'farm_id' },
    );
  }

  if (!existingRobot) {
    await supabase.from('robots').upsert(
      {
        robot_id: robotId,
        name: 'Kdroid UGV Beast #1',
        farm_id: farmId,
        state: 'IDLE',
        battery_pct: 88,
        last_error: null,
      },
      { onConflict: 'robot_id' },
    );
  }

  const now = Date.now();
  const demoRows = [
    {
      capture_id: 'gv-seed-001',
      farm_id: farmId,
      robot_id: robotId,
      crop: 'tomato',
      crop_type: 'tomato',
      status: 'healthy',
      disease_guess: null,
      ripeness: 'turning',
      confidence: '0.94',
      notes: 'Dense green foliage with uniform fruit set.',
      note: 'Dense green foliage with uniform fruit set.',
      image_url: null,
      row_number: 1,
      plant_index: 2,
      scout_run_id: 'gv-run-01',
      seq: 1,
      distance_m: 1.2,
      captured_at: new Date(now - 36 * 60_000).toISOString(),
    },
    {
      capture_id: 'gv-seed-002',
      farm_id: farmId,
      robot_id: robotId,
      crop: 'tomato',
      crop_type: 'tomato',
      status: 'diseased',
      disease_guess: 'Early Blight',
      ripeness: 'green',
      confidence: '0.88',
      notes: 'Concentric brown target spots on lower leaves.',
      note: 'Concentric brown target spots on lower leaves.',
      image_url: null,
      row_number: 1,
      plant_index: 5,
      scout_run_id: 'gv-run-01',
      seq: 2,
      distance_m: 3.1,
      captured_at: new Date(now - 34 * 60_000).toISOString(),
    },
    {
      capture_id: 'gv-seed-003',
      farm_id: farmId,
      robot_id: robotId,
      crop: 'tomato',
      crop_type: 'tomato',
      status: 'caution',
      disease_guess: 'Mild Leaf Curl',
      ripeness: 'mature_green',
      confidence: '0.74',
      notes: 'Slight upward curling on upper canopy margin.',
      note: 'Slight upward curling on upper canopy margin.',
      image_url: null,
      row_number: 2,
      plant_index: 4,
      scout_run_id: 'gv-run-01',
      seq: 3,
      distance_m: 5.4,
      captured_at: new Date(now - 31 * 60_000).toISOString(),
    },
    {
      capture_id: 'gv-seed-004',
      farm_id: farmId,
      robot_id: robotId,
      crop: 'tomato',
      crop_type: 'tomato',
      status: 'healthy',
      disease_guess: null,
      ripeness: 'red_ripe',
      confidence: '0.96',
      notes: 'Healthy fruiting cluster ready for harvest.',
      note: 'Healthy fruiting cluster ready for harvest.',
      image_url: null,
      row_number: null,
      plant_index: null,
      scout_run_id: 'gv-run-02',
      seq: 1,
      distance_m: 1.8,
      captured_at: new Date(now - 18 * 60_000).toISOString(),
    },
    {
      capture_id: 'gv-seed-005',
      farm_id: farmId,
      robot_id: robotId,
      crop: 'tomato',
      crop_type: 'tomato',
      status: 'diseased',
      disease_guess: 'Bacterial Spot',
      ripeness: 'turning',
      confidence: '0.83',
      notes: 'Small dark water-soaked lesions along leaflet edge.',
      note: 'Small dark water-soaked lesions along leaflet edge.',
      image_url: null,
      row_number: null,
      plant_index: null,
      scout_run_id: 'gv-run-02',
      seq: 2,
      distance_m: 4.1,
      captured_at: new Date(now - 16 * 60_000).toISOString(),
    },
  ];

  const { error: insErr } = await supabase.from('scout_records').insert(demoRows);
  if (insErr) {
    throw insErr;
  }

  console.log(`Seeded ${demoRows.length} gv- demo records (image_url: null).`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
