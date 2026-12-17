import {test} from 'node:test'
import assert from 'node:assert/strict'
import {phoneNumber,paidPaise} from '../../components/loyalty/format'
import {operation} from '../../lib/validation/operations'
import {authDestination} from '../../components/auth/destinations'
test('same Indian mobile across display formats',()=>{
 for(const n of ['9820011111','09820011111','+91 98200 11111','919820011111'])assert.equal(phoneNumber(n),'+919820011111')
 for(const n of ['1234','+1 1234567890','+91-0020011111'])assert.equal(phoneNumber(n),null)
})
test('preserve paise without guessing decimal inputs',()=>{
 assert.equal(paidPaise('299.99'),29999)
 assert.equal(paidPaise('300'),30000)
 for(const n of ['','-5','1.005','1e4'])assert.equal(paidPaise(n),null)
})
test('restrict operations and prevent untrusted overrides',()=>{
 assert.equal(operation({op:'cafe_issue_owner_invite',params:{email_address:'other@example.test'}}),null)
 assert.equal(operation({op:'cafe_workspace',params:{role:'owner'}}),null)
 assert.ok(operation({op:'cafe_workspace',params:{}}))
 assert.equal(authDestination('//example.com','/protected'),'/protected')
})
