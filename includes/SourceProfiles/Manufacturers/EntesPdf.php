<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class EntesPdf implements Definition { public static function config(): array { return array( 'id'=>'entes-pdf','manufacturer'=>'ENTES','label'=>'ENTES (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('ENTES','Fiyat'),'default_currency'=>'TRY','sku_pattern'=>'^(?:ENT\\.)?[A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü0-9]*(?:[.-][A-Za-zÇĞİÖŞÜçğıöşü0-9,]+)+','sku_mode'=>'first' ); } }
