(function(root){
    const core=typeof module!=='undefined'&&module.exports?require('../../pdf-parser.js'):root.PPMPdfParser;
    const adapter={
        id:'kondas-ocr-pdf',
        parse(lines){
            const output=[]; const seen=new Set();
            lines.forEach(item=>{
                const match=/\b([XYZ][A-Z0-9]{8,10})\b/.exec(String(item.text||'').toUpperCase());
                if(!match)return;
                const sku=match[1];
                const prices=[...item.text.slice(match.index+match[0].length).matchAll(/\d+(?:\.\d{3})*,\d{2}/g)];
                if(!prices.length||seen.has(sku))return;
                const price=core.parseNumber(prices[prices.length-1][0]);
                if(price===null||price<1)return;
                seen.add(sku);
                output.push({source_row:item.page*10000+item.line+1,sku,name:'KONDAŞ fiyat listesi',price,currency:'TRY'});
            });
            return output;
        }
    };
    core.register(adapter);
    if(typeof module!=='undefined'&&module.exports)module.exports=adapter;
})(typeof window!=='undefined'?window:this);
