<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class MutlusanPdf implements Definition { public static function config(): array { return array( 'id'=>'mutlusan-pdf','manufacturer'=>'Mutlusan','label'=>'MUTLUSAN (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('MUTLUSAN','Fiyat'),'default_currency'=>'TRY','sku_pattern'=>'\\b(?:\\d{3}\\s+\\d{3}\\s+\\d{6}(?:\\s+\\d{2}\\s+\\d{2})?|M[A-Z0-9]+(?:-[A-Z0-9]+)+)\\b','sku_mode'=>'all' ); } }
