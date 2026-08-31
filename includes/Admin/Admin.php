<?php

namespace ProductPriceManager\Admin;

use ProductPriceManager\SourceProfiles\Registry;

final class Admin {
    public function __construct( private Registry $profiles ) {}

    public function register(): void {
        add_action( 'admin_menu', array( $this, 'menu' ) );
        add_action( 'admin_enqueue_scripts', array( $this, 'assets' ) );
    }

    public function menu(): void {
        add_menu_page( 'Product Price Manager', 'Fiyat Yöneticisi', 'manage_woocommerce', 'product-price-manager', array( $this, 'upload_page' ), 'dashicons-chart-line', 56 );
        add_submenu_page( 'product-price-manager', 'Fiyat Listesi Yükle', 'Fiyat Listesi Yükle', 'manage_woocommerce', 'product-price-manager', array( $this, 'upload_page' ) );
        add_submenu_page( 'product-price-manager', 'Fiyat Karşılaştırma', 'Fiyat Karşılaştırma', 'manage_woocommerce', 'ppm-comparison', array( $this, 'comparison_page' ) );
        add_submenu_page( 'product-price-manager', 'Taslaklar ve Oturumlar', 'Taslaklar ve Oturumlar', 'manage_woocommerce', 'ppm-sessions', array( $this, 'sessions_page' ) );
        add_submenu_page( 'product-price-manager', 'Güncelleme Geçmişi', 'Güncelleme Geçmişi', 'manage_woocommerce', 'ppm-history', array( $this, 'history_page' ) );
        add_submenu_page( 'product-price-manager', 'Kaynak Şablonları', 'Kaynak Şablonları', 'manage_woocommerce', 'ppm-profiles', array( $this, 'profiles_page' ) );
        add_submenu_page( 'product-price-manager', 'Hakkında ve Kullanım', 'Hakkında ve Kullanım', 'manage_woocommerce', 'ppm-about', array( $this, 'about_page' ) );
    }

    public function assets( string $hook ): void {
        if ( false === strpos( $hook, 'product-price-manager' ) && false === strpos( $hook, 'ppm-' ) ) { return; }
        wp_enqueue_style( 'ppm-admin', PPM_URL . 'assets/dist/admin.css', array(), PPM_VERSION );
        wp_enqueue_script( 'ppm-xlsx', PPM_URL . 'assets/vendor/xlsx.full.min.js', array(), '0.18.5', true );
        wp_enqueue_style( 'ppm-workflow', PPM_URL . 'assets/dist/workflow.css', array( 'ppm-admin' ), (string) filemtime( PPM_DIR . 'assets/dist/workflow.css' ) );
        wp_enqueue_script( 'ppm-profile-detector', PPM_URL . 'assets/dist/profile-detector.js', array(), (string) filemtime( PPM_DIR . 'assets/dist/profile-detector.js' ), true );
        wp_enqueue_script( 'ppm-admin', PPM_URL . 'assets/dist/admin.js', array( 'ppm-xlsx', 'ppm-profile-detector' ), (string) filemtime( PPM_DIR . 'assets/dist/admin.js' ), true );
        wp_localize_script( 'ppm-admin', 'ppmConfig', array(
            'restUrl' => esc_url_raw( rest_url( 'product-price-manager/v1/' ) ), 'nonce' => wp_create_nonce( 'wp_rest' ),
            'profiles' => array_map( static fn( $profile ) => $profile->browser_config(), $this->profiles->all() ),
            'comparisonUrl' => admin_url( 'admin.php?page=ppm-comparison' ),
            'sessionsUrl' => admin_url( 'admin.php?page=ppm-sessions' ),
            'sessionId' => isset( $_GET['session_id'] ) ? absint( $_GET['session_id'] ) : 0,
        ) );
    }

    public function upload_page(): void { $this->view( 'upload' ); }
    public function comparison_page(): void { if ( empty( $_GET['session_id'] ) ) { $this->sessions_page(); return; } $this->view( 'comparison' ); }
    public function sessions_page(): void { $this->view( 'sessions', array( 'sessions' => $this->sessions() ) ); }
    public function history_page(): void { $this->view( 'history', array( 'batches' => $this->batches() ) ); }
    public function profiles_page(): void { $this->view( 'profiles', array( 'profiles' => $this->profiles->all() ) ); }
    public function about_page(): void { $this->view( 'about' ); }

    private function view( string $name, array $data = array() ): void {
        if ( ! current_user_can( 'manage_woocommerce' ) ) { wp_die( esc_html__( 'Bu sayfayı görüntüleme yetkiniz yok.', 'product-price-manager' ) ); }
        extract( $data, EXTR_SKIP );
        require PPM_DIR . 'admin/views/' . $name . '.php';
    }

    private function sessions(): array { global $wpdb; return $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}ppm_sessions ORDER BY id DESC LIMIT 100", ARRAY_A ); }
    private function batches(): array { global $wpdb; return $wpdb->get_results( "SELECT b.*,s.source_filename,s.manufacturer FROM {$wpdb->prefix}ppm_batches b LEFT JOIN {$wpdb->prefix}ppm_sessions s ON s.id=b.session_id ORDER BY b.id DESC LIMIT 100", ARRAY_A ); }
}
