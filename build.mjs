import {cp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';

const url=(process.env.SUPABASE_URL||'').trim();
const key=(process.env.SUPABASE_PUBLIC_KEY||process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||'').trim();
if(key.startsWith('sb_secret_')||key.includes('service_role'))throw new Error('Chave secreta do Supabase não pode ser usada em build estático.');
if(url&&!/^https:\/\/[^/]+\/?$/.test(url))throw new Error('SUPABASE_URL deve ser uma URL HTTPS sem caminho.');

const output='dist';
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
await cp('public',output,{recursive:true});
const config=`// Gerado automaticamente pelo build da Netlify. Somente chaves públicas.\nexport const SUPABASE_URL = ${JSON.stringify(url)};\nexport const SUPABASE_PUBLIC_KEY = ${JSON.stringify(key)};\n`;
await writeFile(join(output,'config.js'),config,'utf8');
console.log(`Build estático concluído${url&&key?' com Supabase configurado':' sem Supabase configurado'}.`);
