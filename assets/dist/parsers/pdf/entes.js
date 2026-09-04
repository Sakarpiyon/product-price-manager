(function(root){
    const core=typeof module!=='undefined'&&module.exports?require('../../pdf-parser.js'):root.PPMPdfParser;
    const adapter={
        id:'entes-pdf',
        parse:(lines,profile)=>core.rowsForProfile(lines.map(item=>({
            ...item,
            // ENTES has integer prices without a currency suffix and occasional
            // footnote stars. Mark only the final numeric column as TRY so the
            // shared price parser cannot confuse dimensions or package counts.
            text:item.text.replace(/(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\*?\s*$/,'$1 TRY')
        })),profile)
    };
    core.register(adapter);
    if(typeof module!=='undefined'&&module.exports)module.exports=adapter;
})(typeof window!=='undefined'?window:this);
