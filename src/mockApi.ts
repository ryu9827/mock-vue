export type TicketTier = {
	id: string
	name: string
	priceCents: number
	remaining: number
	maxPerOrder: number
}

export type ReservationItem = { tierId: string; quantity: number }

export type ReserveFailureReason = 'SOLD_OUT' | 'LIMIT_EXCEEDED' | 'NETWORK'

// Business rule shared with the backend, which answers LIMIT_EXCEEDED when it is broken.
export const MAX_TICKETS_PER_ORDER = 8

// Mutable so the demo page can change the failure rates at runtime.
export const mockConfig = { fetchFailureRate: 0.2, reserveFailureRate: 0.3 }

const EVENTS: Record<string, { latencyMs: number; tiers: TicketTier[] }> = {
	'tech-summit': {
		latencyMs: 400,
		tiers: [
			{
				id: 'early-bird',
				name: 'Early Bird',
				priceCents: 4900,
				remaining: 0,
				maxPerOrder: 4,
			},
			{
				id: 'general',
				name: 'General Admission',
				priceCents: 8999,
				remaining: 120,
				maxPerOrder: 6,
			},
			{
				id: 'workshop',
				name: 'Workshop Pass',
				priceCents: 14950,
				remaining: 3,
				maxPerOrder: 5,
			},
			{
				id: 'vip',
				name: 'VIP + Dinner',
				priceCents: 29900,
				remaining: 40,
				maxPerOrder: 2,
			},
		],
	},
	// Deliberately slow, so switching away from it shows the stale-response guard.
	'jazz-night': {
		latencyMs: 2000,
		tiers: [
			{
				id: 'standing',
				name: 'Standing',
				priceCents: 1999,
				remaining: 200,
				maxPerOrder: 8,
			},
			{
				id: 'seated',
				name: 'Seated',
				priceCents: 4500,
				remaining: 12,
				maxPerOrder: 4,
			},
			{
				id: 'front-row',
				name: 'Front Row',
				priceCents: 9500,
				remaining: 2,
				maxPerOrder: 4,
			},
		],
	},
	'gallery-popup': { latencyMs: 400, tiers: [] },
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason)
		const onAbort = () => {
			clearTimeout(timer)
			reject(signal?.reason)
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort)
			resolve()
		}, ms)
		signal?.addEventListener('abort', onAbort, { once: true })
	})
}

export async function fetchTiers(
	eventId: string,
	signal?: AbortSignal,
): Promise<TicketTier[]> {
	const event = EVENTS[eventId]
	await delay((event?.latencyMs ?? 400) + Math.random() * 300, signal)
	if (Math.random() < mockConfig.fetchFailureRate)
		throw new Error('Failed to load ticket tiers')
	return (event?.tiers ?? []).map((tier) => ({ ...tier }))
}

// Rejects with the bare reason code, as the contract describes.
export async function reserve(
	eventId: string,
	items: ReservationItem[],
): Promise<{ reservationId: string }> {
	await delay(700 + Math.random() * 500)

	const tiers = EVENTS[eventId]?.tiers ?? []
	const total = items.reduce((sum, item) => sum + item.quantity, 0)
	if (total < 1 || total > MAX_TICKETS_PER_ORDER) throw 'LIMIT_EXCEEDED'
	for (const { tierId, quantity } of items) {
		const tier = tiers.find((candidate) => candidate.id === tierId)
		if (!tier || quantity > tier.remaining) throw 'SOLD_OUT'
		if (quantity < 1 || quantity > tier.maxPerOrder) throw 'LIMIT_EXCEEDED'
	}

	if (Math.random() < mockConfig.reserveFailureRate) {
		const reasons: ReserveFailureReason[] = [
			'SOLD_OUT',
			'LIMIT_EXCEEDED',
			'NETWORK',
		]
		throw reasons[Math.floor(Math.random() * reasons.length)]
	}
	return {
		reservationId: `RSV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
	}
}
