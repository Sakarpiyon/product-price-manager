(function(root){
    'use strict';
    function parse(value) {
        if (String(value).trim()==='') return null;
        const text=String(value).trim().replace(',', '.');
        if (!/^\d+(?:\.\d{1,6})?$/.test(text)) throw Error('Fiyatı binlik ayırıcı olmadan girin. Örnek: 1250,50');
        const n=Number(text); if(!Number.isFinite(n)||n>999999999) throw Error('Fiyat izin verilen sınırı aşıyor.'); return n;
    }
    function calculate(base, percent, direction, rounding) {
        if(!Number.isFinite(percent)||percent<0||percent>1000||(direction==='decrease'&&percent>100)) throw Error('Geçerli bir yüzde girin. Azaltma en fazla %100 olabilir.');
        let value=Number(base)*(1+(direction==='decrease'?-1:1)*percent/100);
        value=Math.round(value*1e6)/1e6;
        if(rounding==='whole') value=Math.round(value);
        else if(rounding==='ceil') value=Math.ceil(value);
        else if(rounding==='ten') value=Math.round(value/10)*10;
        else if(rounding!=='none') throw Error('Yuvarlama seçimi geçersiz.');
        if(!Number.isFinite(value)||value<0||value>999999999) throw Error('Hesaplanan fiyat geçersiz.');
        return value;
    }
    const api={parse,calculate}; if(typeof module!=='undefined') module.exports=api; else root.PPMManualMath=api;
})(typeof window==='undefined'?this:window);
