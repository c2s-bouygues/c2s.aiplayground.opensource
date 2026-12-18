import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import mkcert from 'vite-plugin-mkcert';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		mkcert(),
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter()
		})
	]
});
