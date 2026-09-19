<?php
/**
 * Plugin Name: Product Price Manager
 * Author: Oğuz GÜLAY
 * Author URI: https://www.linkedin.com/in/oguzgulay/
 * Description: Üretici fiyat listelerini mevcut WooCommerce ürünleriyle kesin SKU üzerinden karşılaştırır ve yalnızca açık onayla fiyatları günceller.
 * Version: 0.2.14
 * Requires at least: 6.5
 * Requires PHP: 8.1
 * Requires Plugins: woocommerce
 * WC requires at least: 8.0
 * Text Domain: product-price-manager
 */

defined( 'ABSPATH' ) || exit;

define( 'PPM_VERSION', '0.2.14' );
define( 'PPM_FILE', __FILE__ );
define( 'PPM_DIR', plugin_dir_path( __FILE__ ) );
define( 'PPM_URL', plugin_dir_url( __FILE__ ) );

spl_autoload_register(
    static function ( string $class ): void {
        $prefix = 'ProductPriceManager\\';
        if ( 0 !== strpos( $class, $prefix ) ) {
            return;
        }
        $relative = substr( $class, strlen( $prefix ) );
        $file     = PPM_DIR . 'includes/' . str_replace( '\\', '/', $relative ) . '.php';
        if ( is_readable( $file ) ) {
            require_once $file;
        }
    }
);

register_activation_hook( __FILE__, array( 'ProductPriceManager\\Database\\Migrator', 'activate' ) );

add_action(
    'plugins_loaded',
    static function (): void {
        ProductPriceManager\Core\Plugin::instance()->boot();
    }
);
