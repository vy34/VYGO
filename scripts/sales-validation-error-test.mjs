import assert from 'node:assert/strict'
import { salesValidationError } from '../VYGO_FE/src/features/trade/model/salesValidationError.ts'

assert.equal(salesValidationError({ 'Lines[1].UnitPrice': ['Out of range.'] }, true),
  'Dữ liệu chưa hợp lệ. Dòng 2 · Giá báo: Out of range.')
assert.equal(salesValidationError({ '$.lines[0].quantity': ['Invalid number.'] }, false),
  'Some information is invalid. Line 1 · Quantity: Invalid number.')
const multiple = salesValidationError({ ValidUntil: ['Invalid date.'], PaymentTerms: ['Required.'] }, true)
assert.ok(multiple.includes('Hạn xác nhận điều kiện: Invalid date.'))
assert.ok(multiple.includes('Điều kiện thanh toán: Required.'))
assert.ok(salesValidationError({ UnknownField: ['Invalid.'] }, true).includes('UnknownField: Invalid.'))
assert.ok(salesValidationError({ '': ['Request is required.'] }, false).includes('Request is required.'))
assert.equal(salesValidationError({}, true), 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường của chứng từ.')
assert.equal(salesValidationError({
  r: ['The r field is required.'],
  '$.neededOn': ['The JSON value could not be converted to System.Nullable`1[System.DateOnly]. Path: $.neededOn | LineNumber: 0 | BytePositionInLine: 356.'],
}, true), 'Dữ liệu chưa hợp lệ. Ngày cần hàng: Nhập ngày hợp lệ hoặc để trống nếu chưa có.')
console.log('PASS: sales validation errors identify fields and item rows without losing server details')
