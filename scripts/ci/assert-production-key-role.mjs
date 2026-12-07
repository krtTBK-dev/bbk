const value = process.env.BBK_PRODUCTION_SUPABASE_ANON_KEY;
if (!value) {
  console.error('Missing production Supabase public key.');
  process.exit(2);
}

if (value.startsWith('sb_secret_')) {
  console.error('A Supabase secret key was supplied where the public anon/publishable key is required.');
  process.exit(2);
}

if (value.startsWith('sb_publishable_')) {
  console.log('Production Supabase key type: publishable.');
  process.exit(0);
}

const parts = value.split('.');
if (parts.length !== 3) {
  console.error('Production Supabase public key format is not recognized; value withheld.');
  process.exit(2);
}
try {
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (payload.role !== 'anon') throw new Error('not-anon');
} catch {
  console.error('Production Supabase JWT is not an anon key; value withheld.');
  process.exit(2);
}
console.log('Production Supabase key type: anon.');
