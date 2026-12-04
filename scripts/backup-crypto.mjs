import { createCipheriv,createDecipheriv,randomBytes } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
const [mode,input,output]=process.argv.slice(2);
if(!['seal','open'].includes(mode)||!input||!output)throw new Error('Use seal|open input output');
const secret=process.env.BACKUP_KEY;
if(!/^[a-f0-9]{64}$/i.test(secret??''))throw new Error('BACKUP_KEY must contain 32 random bytes as hex');
const key=Buffer.from(secret,'hex');
const marker=Buffer.from('PEOPLECORE-DB1\n');
const source=await readFile(input);
if(mode==='seal'){
  const nonce=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(marker);
  const ciphertext=Buffer.concat([cipher.update(source),cipher.final()]);
  await writeFile(output,Buffer.concat([marker,nonce,cipher.getAuthTag(),ciphertext]),{flag:'wx'});
}else{
  if(!source.subarray(0,marker.length).equals(marker)||source.length<=marker.length+28)
    throw new Error('Unknown or truncated backup format');
  const nonce=source.subarray(marker.length,marker.length+12);
  const tag=source.subarray(marker.length+12,marker.length+28);
  const decipher=createDecipheriv('aes-256-gcm',key,nonce);
  decipher.setAAD(marker);
  decipher.setAuthTag(tag);
  const plaintext=Buffer.concat([decipher.update(source.subarray(marker.length+28)),decipher.final()]);
  await writeFile(output,plaintext,{flag:'wx'});
}

