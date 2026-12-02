<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
	fetchTiers,
	MAX_TICKETS_PER_ORDER,
	reserve,
	type TicketTier,
} from '../mockApi'

const props = defineProps<{ eventId: string }>()

type TiersState =
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'ready'; tiers: TicketTier[] }

type ReservationState =
	| { status: 'idle' }
	| { status: 'pending' }
	| { status: 'success'; reservationId: string }
	| { status: 'failed'; reason: string }

const FAILURE_MESSAGES: Record<string, string | undefined> = {
	SOLD_OUT:
		'A selected tier has just sold out. Refresh availability and adjust your selection.',
	LIMIT_EXCEEDED:
		'The selection is over the order limits. Reduce the quantity and try again.',
	NETWORK:
		'The request did not go through. Check your connection and try again.',
}

const priceFormatter = new Intl.NumberFormat('en-US', {
	style: 'currency',
	currency: 'USD',
})
const formatPrice = (cents: number) => priceFormatter.format(cents / 100)

const tiersState = ref<TiersState>({ status: 'loading' })
const reservation = ref<ReservationState>({ status: 'idle' })
const quantities = ref<Record<string, number>>({})

// Work started under an aborted controller is stale: the event changed, tiers were reloaded or the component unmounted.
let controller = new AbortController()

async function loadTiers() {
	controller.abort()
	controller = new AbortController()
	const { signal } = controller

	tiersState.value = { status: 'loading' }
	reservation.value = { status: 'idle' }
	quantities.value = {}

	try {
		const tiers = await fetchTiers(props.eventId, signal)
		// Also needed when fetchTiers ignores the signal or its response is already on the way.
		if (signal.aborted) return
		tiersState.value = { status: 'ready', tiers }
	} catch {
		if (signal.aborted) return
		tiersState.value = { status: 'error' }
	}
}

watch(() => props.eventId, loadTiers, { immediate: true })
onBeforeUnmount(() => controller.abort())

const tiers = computed(() =>
	tiersState.value.status === 'ready' ? tiersState.value.tiers : [],
)
const quantityOf = (tier: TicketTier) => quantities.value[tier.id] ?? 0
const isSoldOut = (tier: TicketTier) => tier.remaining <= 0

const lines = computed(() =>
	tiers.value
		.filter((tier) => quantityOf(tier) > 0)
		.map((tier) => ({
			tier,
			quantity: quantityOf(tier),
			subtotalCents: tier.priceCents * quantityOf(tier),
		})),
)
const totalQuantity = computed(() =>
	lines.value.reduce((sum, line) => sum + line.quantity, 0),
)
const totalCents = computed(() =>
	lines.value.reduce((sum, line) => sum + line.subtotalCents, 0),
)

// Highest quantity this tier can reach given its own limits and what is already picked in other tiers.
function limitFor(tier: TicketTier) {
	const pickedElsewhere = totalQuantity.value - quantityOf(tier)
	return Math.max(
		0,
		Math.min(
			tier.maxPerOrder,
			tier.remaining,
			MAX_TICKETS_PER_ORDER - pickedElsewhere,
		),
	)
}

function setQuantity(tier: TicketTier, quantity: number) {
	quantities.value[tier.id] = Math.min(Math.max(quantity, 0), limitFor(tier))
	if (reservation.value.status === 'failed')
		reservation.value = { status: 'idle' }
}

const locked = computed(
	() =>
		reservation.value.status === 'pending' ||
		reservation.value.status === 'success',
)
const canReserve = computed(() => totalQuantity.value > 0 && !locked.value)
const reserveLabel = computed(() => {
	if (reservation.value.status === 'pending') return 'Reserving…'
	return reservation.value.status === 'success' ? 'Reserved' : 'Reserve'
})

function reasonOf(error: unknown) {
	if (typeof error === 'string') return error
	return error instanceof Error ? error.message : 'UNKNOWN'
}

async function submit() {
	if (!canReserve.value) return
	const { signal } = controller
	const items = lines.value.map(({ tier, quantity }) => ({
		tierId: tier.id,
		quantity,
	}))

	reservation.value = { status: 'pending' }
	try {
		const { reservationId } = await reserve(props.eventId, items)
		// reserve() cannot be cancelled, so a result that arrives after the event changed is dropped here.
		if (signal.aborted) return
		reservation.value = { status: 'success', reservationId }
	} catch (error) {
		if (signal.aborted) return
		reservation.value = { status: 'failed', reason: reasonOf(error) }
	}
}
</script>

<template>
	<section
		class="selector"
		aria-label="Ticket selection"
		:aria-busy="tiersState.status === 'loading'"
	>
		<p v-if="tiersState.status === 'loading'" class="notice" role="status">
			Loading tickets…
		</p>

		<div
			v-else-if="tiersState.status === 'error'"
			class="notice notice--error"
			role="alert"
		>
			<p>We couldn’t load the tickets for this event.</p>
			<button type="button" class="btn" @click="loadTiers()">Retry</button>
		</div>

		<p v-else-if="tiers.length === 0" class="notice" role="status">
			No tickets are available for this event.
		</p>

		<template v-else>
			<ul class="tiers">
				<li
					v-for="tier in tiers"
					:key="tier.id"
					class="tier"
					:class="{ 'tier--sold-out': isSoldOut(tier) }"
				>
					<div>
						<h3 class="tier__name">{{ tier.name }}</h3>
						<p class="tier__meta">
							<strong class="tier__price">{{
								formatPrice(tier.priceCents)
							}}</strong>
							· {{ tier.remaining }} left · max {{ tier.maxPerOrder }} per order
						</p>
					</div>

					<p v-if="isSoldOut(tier)" class="tier__sold-out">Sold out</p>
					<div
						v-else
						class="stepper"
						role="group"
						:aria-label="`${tier.name} quantity`"
					>
						<button
							type="button"
							class="stepper__btn"
							:aria-label="`Remove one ${tier.name} ticket`"
							:disabled="locked || quantityOf(tier) === 0"
							@click="setQuantity(tier, quantityOf(tier) - 1)"
						>
							−
						</button>
						<output class="stepper__value">{{ quantityOf(tier) }}</output>
						<button
							type="button"
							class="stepper__btn"
							:aria-label="`Add one ${tier.name} ticket`"
							:disabled="locked || quantityOf(tier) >= limitFor(tier)"
							@click="setQuantity(tier, quantityOf(tier) + 1)"
						>
							+
						</button>
					</div>
				</li>
			</ul>

			<section class="summary" aria-label="Order summary">
				<h3 class="summary__title">Order summary</h3>
				<p v-if="lines.length === 0" class="summary__empty">
					No tickets selected yet.
				</p>
				<ul v-else class="summary__lines">
					<li v-for="line in lines" :key="line.tier.id">
						<span>{{ line.tier.name }} × {{ line.quantity }}</span>
						<span>{{ formatPrice(line.subtotalCents) }}</span>
					</li>
				</ul>
				<p class="summary__total">
					<span
						>Total · {{ totalQuantity }} of
						{{ MAX_TICKETS_PER_ORDER }} tickets</span
					>
					<strong>{{ formatPrice(totalCents) }}</strong>
				</p>
				<p v-if="totalQuantity >= MAX_TICKETS_PER_ORDER" class="summary__hint">
					Order limit reached.
				</p>

				<p
					v-if="reservation.status === 'success'"
					class="banner banner--success"
					role="status"
				>
					Reserved. Your reservation ID is
					<strong>{{ reservation.reservationId }}</strong
					>.
					<button type="button" class="link" @click="loadTiers()">
						Reserve more tickets
					</button>
				</p>
				<div
					v-else-if="reservation.status === 'failed'"
					class="banner banner--error"
					role="alert"
				>
					<strong>Reservation failed ({{ reservation.reason }}).</strong>
					{{
						FAILURE_MESSAGES[reservation.reason] ??
						'Something went wrong. Please try again.'
					}}
					<button type="button" class="link" @click="loadTiers()">
						Refresh availability
					</button>
				</div>

				<button
					type="button"
					class="btn btn--primary"
					:disabled="!canReserve"
					:aria-busy="reservation.status === 'pending'"
					@click="submit()"
				>
					{{ reserveLabel }}
				</button>
			</section>
		</template>
	</section>
</template>

<style scoped>
.selector {
	--border: #e3e1ea;
	--muted: #6b6877;
	--accent: #4f46e5;
	--danger: #b42318;
	--danger-bg: #fef3f2;
	--success: #067647;
	--success-bg: #ecfdf3;

	display: grid;
	gap: 1rem;
}

.notice {
	margin: 0;
	padding: 1.5rem;
	border: 1px dashed var(--border);
	border-radius: 12px;
	text-align: center;
	color: var(--muted);
}

.notice--error {
	display: grid;
	justify-items: center;
	gap: 0.75rem;
	border: 1px solid var(--danger);
	background: var(--danger-bg);
	color: var(--danger);
}

.notice--error p {
	margin: 0;
}

.tiers,
.summary__lines {
	margin: 0;
	padding: 0;
	list-style: none;
}

.tiers {
	display: grid;
	gap: 0.75rem;
}

.tier {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem 1rem;
	padding: 1rem 1.25rem;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: #fff;
}

.tier--sold-out {
	background: #f4f3f7;
	color: var(--muted);
}

.tier__name {
	margin: 0;
	font-size: 1.05rem;
}

.tier__meta {
	margin: 0.15rem 0 0;
	color: var(--muted);
	font-size: 0.9rem;
}

.tier__price {
	color: #1c1b22;
}

.tier--sold-out .tier__price {
	color: inherit;
}

.tier__sold-out {
	margin: 0;
	padding: 0.25rem 0.75rem;
	border-radius: 999px;
	background: #e3e1ea;
	font-size: 0.85rem;
	font-weight: 600;
}

.stepper {
	display: inline-flex;
	align-items: center;
	gap: 0.75rem;
}

.stepper__btn {
	width: 2.25rem;
	height: 2.25rem;
	border: 1px solid var(--border);
	border-radius: 50%;
	background: #fff;
	font-size: 1.25rem;
	line-height: 1;
}

.stepper__btn:hover:not(:disabled) {
	border-color: var(--accent);
	color: var(--accent);
}

.stepper__btn:disabled {
	opacity: 0.4;
}

.stepper__value {
	min-width: 1.5rem;
	text-align: center;
	font-variant-numeric: tabular-nums;
	font-weight: 600;
}

.summary {
	display: grid;
	gap: 0.75rem;
	padding: 1.25rem;
	border: 1px solid var(--border);
	border-radius: 12px;
	background: #fff;
}

.summary__title {
	margin: 0;
	font-size: 1.05rem;
}

.summary__empty,
.summary__hint {
	margin: 0;
	color: var(--muted);
	font-size: 0.9rem;
}

.summary__lines {
	display: grid;
	gap: 0.35rem;
}

.summary__lines li,
.summary__total {
	display: flex;
	justify-content: space-between;
	gap: 1rem;
}

.summary__total {
	margin: 0;
	padding-top: 0.75rem;
	border-top: 1px solid var(--border);
}

.banner {
	margin: 0;
	padding: 0.75rem 1rem;
	border-radius: 8px;
}

.banner--success {
	background: var(--success-bg);
	color: var(--success);
}

.banner--error {
	background: var(--danger-bg);
	color: var(--danger);
}

.btn {
	padding: 0.6rem 1.25rem;
	border: 1px solid var(--border);
	border-radius: 8px;
	background: #fff;
	font-weight: 600;
}

.btn--primary {
	border-color: var(--accent);
	background: var(--accent);
	color: #fff;
}

.btn--primary:disabled {
	opacity: 0.45;
}

.link {
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font-weight: 600;
	text-decoration: underline;
}
</style>
