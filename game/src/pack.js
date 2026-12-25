'use strict';
// Each object is self-contained, including file:// launches with no local web server.
window.unpack = async function (name) {
    const tag=document.getElementById('asset-'+name);
    const text=tag.textContent.trim();
    tag.remove();
    const blocks=[];
    for (let start=0; start<text.length; start+=262144) {
        const part=atob(text.slice(start,start+262144));
        const array=new Uint8Array(part.length);
        for(let i=0;i<part.length;i++)array[i]=part.charCodeAt(i);
        blocks.push(array);
    }
    const stream=new Blob(blocks).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
};
