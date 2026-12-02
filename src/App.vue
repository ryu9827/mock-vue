<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import TicketTierSelector from './components/TicketTierSelector.vue'
import { mockConfig } from './mockApi'

const events = [
	{ id: 'tech-summit', name: 'Tech Summit', hint: 'fast, ~0.5s' },
	{ id: 'jazz-night', name: 'Jazz Night', hint: 'slow, ~2s' },
	{ id: 'gallery-popup', name: 'Gallery Pop-up', hint: 'no tiers' },
]

const eventId = ref(events[0].id)
const currentEvent = computed(() =>
	events.find((event) => event.id === eventId.value),
)
const settings = reactive(mockConfig)
const percent = (rate: number) => `${Math.round(rate * 100)}%`
</script>

<template>
	<main class="page">
		<header>
			<h1>Ticketure</h1>
			<p class="page__lead">
				Pick an event, then choose your tickets. Switch events quickly to see
				the stale-response guard: Jazz Night answers slowly, Tech Summit answers
				fast.
			</p>
		</header>

		<nav class="events" aria-label="Events">
			<button
				v-for="event in events"
				:key="event.id"
				type="button"
				class="events__btn"
				:aria-pressed="event.id === eventId"
				@click="eventId = event.id"
			>
				{{ event.name }}
				<small>{{ event.hint }}</small>
			</button>
		</nav>

		<h2>{{ currentEvent?.name }}</h2>
		<TicketTierSelector :event-id="eventId" />

		<details class="mock">
			<summary>Mock API settings</summary>
			<label>
				Tier fetch failure rate: {{ percent(settings.fetchFailureRate) }}
				<input
					v-model.number="settings.fetchFailureRate"
					type="range"
					min="0"
					max="1"
					step="0.05"
				/>
			</label>
			<label>
				Reserve failure rate: {{ percent(settings.reserveFailureRate) }}
				<input
					v-model.number="settings.reserveFailureRate"
					type="range"
					min="0"
					max="1"
					step="0.05"
				/>
			</label>
		</details>
	</main>
</template>

<style scoped>
.page {
	max-width: 40rem;
	margin: 0 auto;
	padding: 2rem 1rem 4rem;
}

h1 {
	margin: 0;
}

.page__lead {
	margin: 0.25rem 0 1.5rem;
	color: #6b6877;
}

.events {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.events__btn {
	display: grid;
	padding: 0.5rem 1rem;
	border: 1px solid #e3e1ea;
	border-radius: 8px;
	background: #fff;
	text-align: left;
	font-weight: 600;
}

.events__btn small {
	color: #6b6877;
	font-weight: 400;
}

.events__btn[aria-pressed='true'] {
	border-color: #4f46e5;
	box-shadow: inset 0 0 0 1px #4f46e5;
}

.mock {
	margin-top: 2rem;
	color: #6b6877;
	font-size: 0.9rem;
}

.mock label {
	display: grid;
	gap: 0.25rem;
	margin-top: 0.75rem;
	max-width: 18rem;
}
</style>
