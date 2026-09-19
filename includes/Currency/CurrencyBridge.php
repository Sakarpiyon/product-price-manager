<?php
namespace ProductPriceManager\Currency;

final class CurrencyBridge {
    public function active(): bool {return function_exists('acm_get_enabled_currencies')&&function_exists('acm_get_product_source_prices')&&function_exists('acm_update_product_source_prices');}
    public function currencies(): array {return $this->active()?acm_get_enabled_currencies():array('TRY'=>'TRY — Türk Lirası');}
    public function source($product): array {if($this->active()){$value=acm_get_product_source_prices($product->get_id());if(is_array($value))return $value;}return array('currency'=>'TRY','regular'=>$product->get_regular_price('edit'),'sale'=>$product->get_sale_price('edit'),'rate'=>1,'rate_date'=>'');}
    public function save($product,string $currency,$regular,$sale): bool {if($this->active())return acm_update_product_source_prices($product->get_id(),$currency,$regular,$sale);$product->set_regular_price($regular);$product->set_sale_price($sale);$product->save();return true;}
    public function rates(): array {$out=array('TRY'=>1.0);foreach($this->currencies() as $code=>$label)if($code!=='TRY'&&function_exists('acm_get_active_rate')){$rate=acm_get_active_rate($code);if($rate)$out[$code]=$rate;}return $out;}
}
