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
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/expand', array( 'methods' => 'POST', 'callback' => array( $this, 'expand_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/complete', array( 'methods' => 'POST', 'callback' => array( $this, 'complete_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions', array( 'methods' => 'POST', 'callback' => array( $this, 'create_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)', array( 'methods' => 'GET', 'callback' => array( $this, 'get_session' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/rows/(?P<row_id>\\d+)', array( 'methods' => 'PATCH', 'callback' => array( $this, 'update_row' ), 'permission_callback' => $permission ) );
        register_rest_route( 'product-price-manager/v1', '/sessions/(?P<id>\\d+)/apply', array( 'methods' => 'POST', 'callback' => array( $this, 'apply' ), 'permission_callback' => $permission ) );
    }

    public function permission(): bool {
        return current_user_can( 'manage_woocommerce' ) || current_user_can( 'manage_options' );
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
