// minimalPreset と同構成。maskable/apple の余白はブランド色で塗る
// （npx 実行時にローカルへパッケージを置かずに済むよう import しない）
// 再生成: npx @vite-pwa/assets-generator -r app -c app/pwa-assets-generator.config.mjs
export default {
	images: 'public/icons/icon.svg',
	preset: {
		transparent: {
			sizes: [64, 192, 512],
			favicons: [[64, 'favicon.ico']],
		},
		maskable: {
			sizes: [512],
			padding: 0.3,
			resizeOptions: { background: '#4466cc' },
		},
		apple: {
			sizes: [180],
			padding: 0.3,
			resizeOptions: { background: '#4466cc' },
		},
	},
}
