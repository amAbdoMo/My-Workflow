<?php
/**
 * Include from your plugin's main file. See WorkflowY > Products > Settings.
 * Keep this file and the registration call in every version you ship.
 */
defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'workflowy_register_updates_v1' ) ) {
    function workflowy_register_updates_v1( $main_file, $product, $edition = 'Free', $license = '' ) {
        $plugin = plugin_basename( $main_file );
        $base   = 'https://workflow.abdom.me/api/updates/';
        $body   = static function () use ( $product, $edition, $license ) {
            $site = strtolower( wp_parse_url( home_url(), PHP_URL_HOST ) );
            return array(
                'productId'    => $product,
                'edition'      => $edition,
                'installation' => 'Free' === $edition ? hash( 'sha256', $product . $site ) : $site,
                'key'          => $license instanceof Closure ? $license() : $license,
            );
        };
        $request = static function ( $action, $version, $options = array() ) use ( $base, $body ) {
            return wp_safe_remote_post( $base . $action, $options + array(
                'headers'     => array( 'Content-Type' => 'application/json' ),
                'body'        => wp_json_encode( $body() + array( 'version' => $version ) ),
                'timeout'     => 8,
                'redirection' => 0,
            ) );
        };
        $prefix = $base . 'download/' . rawurlencode( $product ) . '/' . $edition . '/';

        add_filter( 'update_plugins_workflow.abdom.me', static function ( $update, $data, $file ) use ( $request, $plugin, $prefix ) {
            if ( $plugin !== $file ) {
                return $update;
            }
            $response = $request( 'check', $data['Version'] );
            if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) {
                return $update;
            }
            $info = json_decode( wp_remote_retrieve_body( $response ), true );
            if ( empty( $info['version'] ) || empty( $info['sha256'] ) ) {
                return $update;
            }
            return array(
                'slug'    => dirname( $plugin ),
                'version' => $info['version'],
                'url'     => $data['PluginURI'] ?? '',
                'package' => $prefix . $info['version'] . '/' . $info['sha256'],
            );
        }, 10, 3 );

        // Cache only version and checksum in the WordPress update transient, never a customer key.
        add_filter( 'upgrader_pre_download', static function ( $reply, $package, $upgrader, $extra = array() ) use ( $request, $prefix, $plugin ) {
            if ( false !== $reply || 0 !== strpos( $package, $prefix ) ||
                ( isset( $extra['plugin'] ) && $plugin !== $extra['plugin'] ) ) {
                return $reply;
            }
            if ( ! preg_match( '~^([0-9.]+)/([0-9a-f]{64})$~D', substr( $package, strlen( $prefix ) ), $match ) ) {
                return new WP_Error( 'workflowy_package', 'Invalid WorkflowY update package.' );
            }
            $temp = wp_tempnam( 'workflowy.zip' );
            if ( ! $temp ) {
                return new WP_Error( 'workflowy_temp', 'Cannot create a temporary update file.' );
            }
            $response = $request( 'download', $match[1], array( 'stream' => true, 'filename' => $temp, 'timeout' => 120 ) );
            if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ||
                ! is_file( $temp ) || ! hash_equals( $match[2], (string) hash_file( 'sha256', $temp ) ) ) {
                wp_delete_file( $temp );
                return new WP_Error( 'workflowy_download', 'Update unavailable. Check the license and refresh the available updates.' );
            }
            return $temp;
        }, 10, 4 );
    }
}
