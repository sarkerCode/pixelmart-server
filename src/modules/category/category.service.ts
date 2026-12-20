import { isValidObjectId } from "mongoose";

import { ApiError } from "../../utils/ApiError";
import { Category, type ICategory } from "./category.model";

export async function findCategoryByIdOrThrow(id: string): Promise<ICategory> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Category not found");
  }
  const category = await Category.findById(id).lean<ICategory>();
  if (!category) {
    throw new ApiError(404, "Category not found");
  }
  return category;
}

/**
 * Gate for product create/update (S10): the category must exist and be
 * active — sellers can never pick an inactive category.
 */
export async function assertCategoryActive(id: string): Promise<ICategory> {
  const category = await findCategoryByIdOrThrow(id);
  if (!category.isActive) {
    throw new ApiError(400, "Category is not active");
  }
  return category;
}
