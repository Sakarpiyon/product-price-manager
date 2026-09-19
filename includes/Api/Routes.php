<?php

namespace ProductPriceManager\Api;

use ProductPriceManager\Drafts\DraftService;
use ProductPriceManager\Import\SessionService;
use ProductPriceManager\Pricing\PriceUpdateService;
use ProductPriceManager\SourceProfiles\Registry;
use RuntimeException;
use Throwable;
use WP_REST_Request;
use WP_REST_Response;

final class Routes {
    public function __construct( private Registry $profiles ) {}

    public function register(): void {
        add_action( 'rest_api_init', array( $this, 'routes' ) );
    }

    public function routes(): void {
        $permission = array( $this, 'permission' );
        register_rest_route('product-price-manager/v1','/manual/draft',array('methods'=>'POST','permission_callback'=>$permission,'callback'=>function($request){return $this->respond(fn()=>(new \ProductPriceManager\Drafts\ManualSession())->run($request->get_json_params()?:array()));}));
        register_rest_route('product-price-manager/v1', '/manual/products', array('methods'=>'GET','permission_callback'=>$permission,'callback'=>function($request) { return $this->respond(fn()=>(new \ProductPriceManager\Pricing\ManualPriceService())->products($request->get_params())); }));
        register_rest_route('product-price-manager/v1', '/manual/apply', array('methods'=>'POST','permission_callback'=>$permission,'callback'=>function($request) { return $this->respond(fn()=>(new \ProductPriceManager\Pricing\ManualPriceService())->apply($request->get_json_params() ?: array())); }));
        register_rest_route('product-price-manager/v1', '/manual/currency', array('methods'=>'POST','permission_callback'=>$permission,'callback'=>function($request) { return $this->respond(fn()=>(new \ProductPriceManager\Pricing\ManualPriceService())->change_currency($request->get_json_params() ?: array())); }));
        register_rest_route( 'product-price-manager/v1', '/brand-evidence', array( 'methods'=>'POST', 'callback'=>array($this,'brand_evidence'), 'permission_callback'=>$permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/delete', array( 'methods' => 'POST', 'callback' => array( $this, 'delete_sessions' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/delete', array( 'methods' => 'POST', 'callback' => array( $this, 'delete_draft' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/catalog-counts', array( 'methods' => 'GET', 'callback' => array( $this, 'catalog_counts' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/catalog-match-count', array( 'methods' => 'POST', 'callback' => array( $this, 'catalog_match_count' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/catalog-resolve-skus', array( 'methods' => 'POST', 'callback' => array( $this, 'catalog_resolve_skus' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/exchange-rates', array( 'methods' => 'GET', 'callback' => array( $this, 'exchange_rates' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/expand', array( 'methods' => 'POST', 'callback' => array( $this, 'expand_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/complete', array( 'methods' => 'POST', 'callback' => array( $this, 'complete_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions', array( 'methods' => 'POST', 'callback' => array( $this, 'create_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)', array( 'methods' => 'GET', 'callback' => array( $this, 'get_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/rows/(?P<row_id>\\d+)', array( 'methods' => 'PATCH', 'callback' => array( $this, 'update_row' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/apply', array( 'methods' => 'POST', 'callback' => array( $this, 'apply' ), 'permission_callback' => $permission ) );
    }

    public function delete_draft( WP_REST_Request $request ): WP_REST_Response {
        return $this->respond( fn() => ( new SessionService( $this->profiles ) )->delete_draft( (int) $request['id'], get_current_user_id(), true === $request->get_param( 'confirmed' ) ) );
    }

    public function delete_sessions( WP_REST_Request $request ): WP_REST_Response {
        $ids = $request->get_param( 'ids' );
        return $this->respond( fn() => ( new SessionService( $this->profiles ) )->delete_many(
            is_array( $ids ) ? $ids : array(), get_current_user_id(), true === $request->get_param( 'confirmed' )
        ) );
    }

    public function brand_evidence( WP_REST_Request $request ): WP_REST_Response {
        return $this->respond( function () use ($request) {
            $skus = $request->get_param('skus');
            if ( ! is_array($skus) ) { throw new RuntimeException('Ürün kodları listesi gereklidir.'); }
            return (new \ProductPriceManager\WooCommerce\BrandEvidence())->inspect($skus);
        } );
    }

    public function permission(): bool {
        return current_user_can( 'manage_woocommerce' ) || current_user_can( 'manage_options' );
    }

    public function catalog_counts( WP_REST_Request $request ): WP_REST_Response {
        return $this->respond( fn() => ( new \ProductPriceManager\WooCommerce\ProductLookup() )->counts( sanitize_text_field( (string) $request->get_param( 'manufacturer' ) ) ) );
    }

    public function catalog_match_count( WP_REST_Request $request ): WP_REST_Response {
        return $this->respond( function () use ( $request ) {
            $skus = $request->get_param( 'skus' );
            if ( ! is_array( $skus ) ) { throw new RuntimeException( 'Ürün kodları listesi gereklidir.' ); }
            return ( new \ProductPriceManager\WooCommerce\ProductLookup() )->match_count( sanitize_text_field( (string) $request->get_param( 'manufacturer' ) ), $skus );
        } );
    }

    public function catalog_resolve_skus( WP_REST_Request $request ): WP_REST_Response {
        return $this->respond( function () use ( $request ) {
            $skus = $request->get_param( 'skus' );
            if ( ! is_array( $skus ) ) { throw new RuntimeException( 'Ürün kodları listesi gereklidir.' ); }
            return ( new \ProductPriceManager\WooCommerce\ProductLookup() )->resolve_skus(
                sanitize_text_field( (string) $request->get_param( 'manufacturer' ) ), $skus
            );
        } );
    }

    public function exchange_rates(): WP_REST_Response {
        return $this->respond( function(){ $bridge=new \ProductPriceManager\Currency\CurrencyBridge();if(!$bridge->active())return (new \ProductPriceManager\ExchangeRates\TcmbRates())->latest();return array_merge(array('date'=>current_time('Y-m-d'),'source'=>'Döviz ve Kaynak Fiyat Yöneticisi','currencies'=>$bridge->currencies()),$bridge->rates()); } );
    }

    public function create_session( WP_REST_Request $request ): WP_REST_Response { return $this->respond( fn() => ( new SessionService( $this->profiles ) )->create( $request->get_json_params() ?: array(), get_current_user_id() ) ); }
    public function expand_session( WP_REST_Request $request ): WP_REST_Response { return $this->respond( function () use ( $request ) { if ( true !== $request->get_param( 'confirmed' ) ) { throw new RuntimeException( 'Arama kapsamını genişletmek için onay gereklidir.' ); } return ( new SessionService( $this->profiles ) )->expand( (int) $request['id'], get_current_user_id() ); } ); }
    public function complete_session( WP_REST_Request $request ): WP_REST_Response { return $this->respond( fn() => ( new SessionService( $this->profiles ) )->complete( (int) $request['id'], get_current_user_id() ) ); }
    public function get_session( WP_REST_Request $request ): WP_REST_Response { return $this->respond( fn() => ( new SessionService( $this->profiles ) )->get( (int) $request['id'], get_current_user_id() ) ); }
    public function update_row( WP_REST_Request $request ): WP_REST_Response { return $this->respond( fn() => ( new DraftService() )->update( (int) $request['id'], (int) $request['row_id'], $request->get_json_params() ?: array(), get_current_user_id() ) ); }
    public function apply( WP_REST_Request $request ): WP_REST_Response { $data = $request->get_json_params() ?: array(); return $this->respond( fn() => ( new PriceUpdateService() )->apply( (int) $request['id'], $data['row_ids'] ?? array(), get_current_user_id(), is_array( $data['brand_reviews'] ?? null ) ? $data['brand_reviews'] : array() ) ); }

    private function respond( callable $callback ): WP_REST_Response {
        try { return new WP_REST_Response( array( 'success' => true, 'data' => $callback() ) ); }
        catch ( RuntimeException $exception ) { return new WP_REST_Response( array( 'success' => false, 'message' => $exception->getMessage() ), 400 ); }
        catch ( Throwable $exception ) { return new WP_REST_Response( array( 'success' => false, 'message' => 'Beklenmeyen bir işlem hatası oluştu.' ), 500 ); }
    }
}
