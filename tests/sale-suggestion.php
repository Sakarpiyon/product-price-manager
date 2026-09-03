<?php
require_once dirname(__DIR__).'/includes/Pricing/SaleSuggestion.php';
use ProductPriceManager\Pricing\SaleSuggestion;
foreach (array(
    array(2970,1485,3080,1540), array(2916,1458,3024,1512),
    array(100,40,123.75,50), array(100,40,80,32),
    array(100,0,120,0), array(0,25,120,25), array(100,40,null,40),
    array(100,40,0,40), array(100,99,1,0), array(100,40,101.25,41)
) as [$regular,$sale,$proposed,$expected]) {
    if ((float)$expected !== SaleSuggestion::calculate($regular,$sale,$proposed)) { throw new RuntimeException('Fiyat oranı/yuvarlama başarısız.'); }
}
echo "PASS: indirim oranı, fiyat artış/azalışı, tam TL yuvarlama, eksik/geçersiz oran koruması.\n";
