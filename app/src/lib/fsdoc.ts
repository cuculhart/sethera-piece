// File System Access API / launchQueue / ハンドルの IndexedDB 永続化 /
// PWA インストールプロンプト。Chromium 系限定の API を存在チェック付きで
// 使うため、存在しない環境では各 HAS_* が false になり呼び出し側が
// フォールバックに回る。

declare global {
	interface BeforeInstallPromptEvent extends Event {
		prompt(): Promise<void>
		readonly userChoice: Promise<{
			outcome: 'accepted' | 'dismissed'
		}>
	}
	interface FilePickerAcceptType {
		description?: string
		accept: Record<string, string[]>
	}
	interface OpenFilePickerOptions {
		types?: FilePickerAcceptType[]
		excludeAcceptAllOption?: boolean
		multiple?: boolean
	}
	interface SaveFilePickerOptions {
		types?: FilePickerAcceptType[]
		excludeAcceptAllOption?: boolean
		suggestedName?: string
	}
	interface FileSystemHandle {
		queryPermission?(descriptor: {
			mode: 'read' | 'readwrite'
		}): Promise<PermissionState>
		requestPermission?(descriptor: {
			mode: 'read' | 'readwrite'
		}): Promise<PermissionState>
	}
	interface LaunchParams {
		readonly files: readonly FileSystemFileHandle[]
	}
	interface LaunchQueue {
		setConsumer(consumer: (params: LaunchParams) => void): void
	}
	interface Window {
		showOpenFilePicker?(
			options?: OpenFilePickerOptions
		): Promise<FileSystemFileHandle[]>
		showSaveFilePicker?(
			options?: SaveFilePickerOptions
		): Promise<FileSystemFileHandle>
		launchQueue?: LaunchQueue
	}
}

export const HAS_SAVE_PICKER =
	typeof window !== 'undefined' && !!window.showSaveFilePicker
export const HAS_OPEN_PICKER =
	typeof window !== 'undefined' && !!window.showOpenFilePicker

/** 「開く」ピッカーの型フィルタ（Piece/Veche/旧JSON のすべてを受理） */
export const DOC_OPEN_TYPES: FilePickerAcceptType[] = [
	{
		description: 'Sethera document',
		accept: { 'application/json': ['.chspf', '.json', '.chsvf'] },
	},
]

/** 「名前を付けて保存」ピッカーの型選択。.chspf が既定（先頭） */
export const DOC_SAVE_TYPES: FilePickerAcceptType[] = [
	{
		description: 'Sethera Piece (.chspf)',
		accept: { 'application/json': ['.chspf'] },
	},
	{
		description: 'JSON (.json)',
		accept: { 'application/json': ['.json'] },
	},
]

/** picker のキャンセル（AbortError）かどうか */
export const isPickerAbort = (e: unknown): boolean =>
	e instanceof DOMException && e.name === 'AbortError'

/** ハンドルへの書込権限を確認し、必要ならユーザーへ要求する。
 *  requestPermission はユーザー操作の中でのみ有効（保存ボタンの
 *  クリック内で呼ぶこと）。 */
export async function ensureWritePermission(
	h: FileSystemFileHandle
): Promise<boolean> {
	if (!h.queryPermission) return true
	if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted')
		return true
	if (!h.requestPermission) return false
	return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
}

export async function writeDocTo(
	h: FileSystemFileHandle,
	text: string
): Promise<void> {
	const w = await h.createWritable()
	await w.write(text)
	await w.close()
}

// ── IndexedDB（FileSystemHandle は構造化複製可能なのでそのまま保存できる） ──

const IDB_NAME = 'sethera-fs'
const IDB_STORE = 'handles'
const IDB_KEY = 'doc'

function idb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(IDB_NAME, 1)
		req.onupgradeneeded = () => {
			req.result.createObjectStore(IDB_STORE)
		}
		req.onsuccess = () => resolve(req.result)
		req.onerror = () => reject(req.error)
	})
}

export async function storeDocHandle(
	h: FileSystemFileHandle
): Promise<void> {
	try {
		const db = await idb()
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readwrite')
			tx.objectStore(IDB_STORE).put(h, IDB_KEY)
			tx.oncomplete = () => resolve()
			tx.onerror = () => reject(tx.error)
		})
		db.close()
	} catch {
		// IDB 不可の環境ではハンドル永続化を諦める（保存自体は動く）
	}
}

export async function loadDocHandle(): Promise<
	FileSystemFileHandle | undefined
> {
	try {
		const db = await idb()
		const h = await new Promise<FileSystemFileHandle | undefined>(
			(resolve, reject) => {
				const req = db
					.transaction(IDB_STORE, 'readonly')
					.objectStore(IDB_STORE)
					.get(IDB_KEY)
				req.onsuccess = () =>
					resolve(req.result as FileSystemFileHandle | undefined)
				req.onerror = () => reject(req.error)
			}
		)
		db.close()
		return h
	} catch {
		return undefined
	}
}
