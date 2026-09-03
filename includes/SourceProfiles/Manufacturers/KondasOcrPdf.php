<?php
namespace ProductPriceManager\SourceProfiles\Manufacturers;
use ProductPriceManager\SourceProfiles\Contracts\Definition;
final class KondasOcrPdf implements Definition { public static function config(): array { return array( 'id'=>'kondas-ocr-pdf','manufacturer'=>'KONDAŞ','label'=>'KONDAŞ (PDF)','file_types'=>array('pdf'),'parser'=>'pdf-lines','pdf_terms'=>array('ZnPS','ZnPP'),'default_currency'=>'TRY' ); } }
