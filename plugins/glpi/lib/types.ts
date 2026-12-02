/**
 * GLPI types (Low-Level REST API)
 */

/** Ticket status (1-6) */
export enum TicketStatus {
	New = 1,
	Processing_Assigned = 2,
	Processing_Planned = 3,
	Pending = 4,
	Solved = 5,
	Closed = 6
}

/** Ticket type */
export enum TicketType {
	Incident = 1,
	Request = 2
}

/** Urgency / priority levels */
export enum Urgency {
	VeryLow = 1,
	Low = 2,
	Medium = 3,
	High = 4,
	VeryHigh = 5
}

export interface GlpiTicket {
	id?: number;
	name: string;
	content: string;
	status: number;
	urgency: number;
	priority: number;
	impact: number;
	type: number;
	entities_id?: number;
	date?: string;
	date_mod?: string;
	date_creation?: string;
	closedate?: string;
	solvedate?: string;
	users_id_recipient?: number;
	users_id_lastupdater?: number;
	itilcategories_id?: number;
	requesttypes_id?: number;
	locations_id?: number;
	is_deleted?: number;
	actiontime?: number;
	global_validation?: number;
	externalid?: string;
}

export interface CachedSession {
	token: string;
	expiresAt: number; // Unix timestamp in ms
}

export interface CreateTicketResponse {
	id: number;
	message?: string;
}

export interface TicketSearchCriteria {
	status?: TicketStatus;
	searchText?: string;
	limit?: number;
}

export interface GlpiSearchResponse {
	totalcount?: number;
	count?: number;
	data?: Array<Record<string, string | number>>;
}

export interface GlpiToolResult<T = unknown> {
	success: boolean;
	data?: T;
	message: string;
	error?: string;
}
