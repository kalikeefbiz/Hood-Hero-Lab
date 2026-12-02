const fs=require('fs'), path=require('path');
const dir=process.argv[2], out=process.argv[3];
const BASIS=require('/tmp/basis.cjs');
const sharp=require('/tmp/tools/node_modules/sharp');
BASIS({wasmBinary:fs.readFileSync(path.join(dir,'basis_transcoder.wasm'))}).then(async (M)=>{
  M.initializeBasis();
  fs.mkdirSync(out,{recursive:true});
  for (const f of process.argv.slice(4)) {
    const k=new M.KTX2File(new Uint8Array(fs.readFileSync(f)));
    const w=k.getWidth(), h=k.getHeight();
    k.startTranscoding();
    const RGBA32=13;
    const size=k.getImageTranscodedSizeInBytes(0,0,0,RGBA32);
    const dst=new Uint8Array(size);
    k.transcodeImage(dst,0,0,0,RGBA32,0,-1,-1);
    k.close(); k.delete();
    const name=path.basename(f).replace(/\.ktx2$/,'.png');
    await sharp(Buffer.from(dst),{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(out,name));
    console.log(name,w,h);
  }
});
