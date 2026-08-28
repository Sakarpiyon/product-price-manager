<?php defined( 'ABSPATH' ) || exit; ?>
<div class="wrap ppm-wrap">
    <h1>Fiyat Karşılaştırma</h1>
    <div id="ppm-notices" aria-live="polite"></div>
    <div id="ppm-comparison-app"><p>Oturum yükleniyor…</p></div>
</div>
<div id="ppm-confirm-modal" class="ppm-modal" hidden role="dialog" aria-modal="true" aria-labelledby="ppm-modal-title">
    <div class="ppm-modal__panel"><h2 id="ppm-modal-title">Fiyat güncellemelerini onaylayın</h2><div id="ppm-modal-summary"></div><p class="ppm-modal__actions"><button type="button" class="button" data-ppm-close>Vazgeç</button> <button type="button" class="button button-primary" id="ppm-confirm-apply">Seçilen Fiyatları Güncelle</button></p></div>
</div>
<aside id="ppm-product-preview" class="ppm-product-preview" hidden aria-live="polite" aria-label="Ürün ön izlemesi"></aside>
