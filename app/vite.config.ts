import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
	base: '/sethera-piece/',
	plugins: [
		react(),
		VitePWA({
			registerType: 'autoUpdate',
			// Webフォントはサブセット分割でファイル数が膨大なので precache せず、
			// 実際に使われたものだけ実行時キャッシュする（オフラインで見た目維持）
			workbox: {
				runtimeCaching: [
					{
						urlPattern: /\/assets\/.*\.woff2?$/,
						handler: 'CacheFirst',
						options: {
							cacheName: 'sethera-fonts',
							expiration: {
								maxEntries: 200,
								maxAgeSeconds: 60 * 60 * 24 * 365,
							},
						},
					},
				],
			},
			includeAssets: [
				'icons/favicon.ico',
				'icons/apple-touch-icon-180x180.png',
			],
			manifest: {
				name: 'Sethera Piece',
				short_name: 'Piece',
				description:
					'Freeform visual board with live calculations. No cells, just pieces.',
				start_url: '/sethera-piece/',
				scope: '/sethera-piece/',
				display: 'standalone',
				theme_color: '#4466cc',
				background_color: '#4466cc',
				icons: [
					{
						src: 'icons/pwa-64x64.png',
						sizes: '64x64',
						type: 'image/png',
					},
					{
						src: 'icons/pwa-192x192.png',
						sizes: '192x192',
						type: 'image/png',
					},
					{
						src: 'icons/pwa-512x512.png',
						sizes: '512x512',
						type: 'image/png',
					},
					{
						src: 'icons/maskable-icon-512x512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
					{
						src: 'icons/icon.svg',
						sizes: 'any',
						type: 'image/svg+xml',
					},
				],
				file_handlers: [
					{
						action: '/sethera-piece/',
						accept: {
							'application/json': ['.chspf', '.json', '.chsvf'],
						},
					},
				],
			},
		}),
	],
})
