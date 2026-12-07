import { HttpContext } from '@adonisjs/core/http';
import { BaseSerializer } from '@adonisjs/core/transformers';

/**
 * Custom serializer for API responses that ensures consistent JSON structure
 * across all API endpoints. Wraps response data in a 'data' property and handles
 * pagination metadata for Lucid ORM query results.
 */
class ApiSerializer extends BaseSerializer<{
	Wrap: 'data';
	PaginationMetaData: ReturnType<ApiSerializer['definePaginationMetaData']>;
}> {
	/**
	 * Wraps all serialized data under this key in the response object.
	 * Example: { data: [...] } instead of returning raw arrays/objects
	 */
	wrap = 'data' as const;

	/**
	 * Validates and defines pagination metadata structure for paginated responses.
	 * Ensures that pagination info from Lucid queries is properly formatted.
	 *
	 * @throws Error if metadata doesn't match Lucid's pagination structure
	 */
	definePaginationMetaData(metadata: unknown) {
		if (!this.isLucidPaginatorMetaData(metadata)) {
			throw new Error('Invalid pagination metadata. Expected metadata to contain Lucid pagination keys');
		}

		return metadata;
	}
}

/**
 * Single instance of ApiSerializer used across the application
 */
const serializer = new ApiSerializer();
const serialize = Object.assign(
	async function (this: HttpContext, ...[data, resolver]: Parameters<ApiSerializer['serialize']>) {
		return serializer.serialize(data, resolver ?? this.containerResolver);
	},
	{
		async withoutWrapping(
			this: HttpContext,
			...[data, resolver]: Parameters<ApiSerializer['serializeWithoutWrapping']>
		) {
			return serializer.serializeWithoutWrapping(data, resolver ?? this.containerResolver);
		},
	},
) as ApiSerializer['serialize'] & { withoutWrapping: ApiSerializer['serializeWithoutWrapping'] };

/**
 * Adds the serialize method to all HttpContext instances.
 * Usage in controllers: return ctx.serialize(data)
 * This ensures all API responses follow the same structure with data wrapping.
 */
HttpContext.instanceProperty('serialize', serialize);

/**
 * Module augmentation to add the serialize method to HttpContext.
 * This allows controllers to use ctx.serialize() for consistent API responses.
 */
declare module '@adonisjs/core/http' {
	export interface HttpContext {
		serialize: typeof serialize;
	}
}
