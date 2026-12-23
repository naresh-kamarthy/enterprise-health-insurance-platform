import mongoose, { Schema } from 'mongoose'
import { productCoverageTypeSchema, productStatusSchema } from '@ehim/contracts'

const productSchema = new Schema(
  {
    _id: { type: String, required: true },
    code: { type: String, required: true, unique: true, match: /^[A-Z0-9][A-Z0-9_-]{2,31}$/ },
    name: { type: String, required: true },
    description: { type: String, default: null },
    coverageType: { type: String, required: true, enum: productCoverageTypeSchema.options },
    sumInsured: { type: Number, required: true, min: 0 },
    deductible: { type: Number, required: true, min: 0, default: 0 },
    status: { type: String, required: true, enum: productStatusSchema.options, default: 'DRAFT' },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

productSchema.index({ status: 1, name: 1 })

export const ProductModel: any =
  mongoose.models.EhimProduct ?? mongoose.model('EhimProduct', productSchema)
