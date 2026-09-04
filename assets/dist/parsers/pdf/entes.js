(function(root){
    const core=typeof module!=='undefined'&&module.exports?require('../../pdf-parser.js'):root.PPMPdfParser;
    const adapter={
        id:'entes-pdf',
        parse:(lines,profile)=>{
            let tableCurrency=profile.default_currency;
            const normalized=lines.map(item=>{
                // ENTES prints the currency once in each table header, not in
                // every product row. Preserve that header context until the
                // next explicit EUR/TL table heading is encountered.
                if(/(?:fiyat[^\n]*€|€[^\n]*fiyat)/i.test(item.text)) tableCurrency='EUR';
                else if(/(?:fiyat[^\n]*\bTL\b|\bTL\b[^\n]*fiyat)/i.test(item.text)) tableCurrency='TRY';
                return {
                    ...item,
                    // Integer prices and occasional footnote stars need an
                    // explicit suffix for the shared final-column parser.
                    text:item.text.replace(/(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\*?\s*$/,`$1 ${tableCurrency}`)
                };
            });
            return core.rowsForProfile(normalized,profile);
        }
    };
    core.register(adapter);
    if(typeof module!=='undefined'&&module.exports)module.exports=adapter;
})(typeof window!=='undefined'?window:this);
