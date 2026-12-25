import { isAbsolute, relative, resolve } from 'node:path'

// Browser-only fixtures: production services are never used when this mode is on.
export const fixtureMode = process.env.TMS_AUDIT_FIXTURE === '1'
export const fixtureAccount = fixtureMode ? 'fixture-driver' : undefined
export const fixturePassword = fixtureMode ? 'fixture-password' : undefined

const mainId = '9ca1a6d0-a3f9-45fb-adea-53ffbddf3715'
const pendingId = '92a00000-0000-4000-8000-000000000002'
const completedId = '92a00000-0000-4000-8000-000000000003'
export const auditWaybills = { pending: pendingId, completed: completedId }
const date = '2026-11-16T09:30:00+08:00'
const routeDetails = {
  originCity: '武汉', destinationCity: '杭州',
  fromStationName: '武汉东西湖物流中心', toStationName: '杭州钱塘仓配中心',
  shipperAddress: '武汉市东西湖区临空港大道 88 号 2 号库',
  receiverAddress: '杭州市钱塘区江东一路 168 号卸货平台',
  senderName: '张师傅', senderPhone: '13100000001', receiverName: '周师傅', receiverPhone: '13100000002',
  cargoName: '标准箱装货物', cargoWeightTon: 18.4, freightAmount: 4860,
  plannedLoadTime: date, plannedUnloadTime: date, remainingDistanceKm: 724.8,
  routePoints: [{ longitude: 114.18, latitude: 30.61 }, { longitude: 120.47, latitude: 30.31 }],
}

// Simulate a server page cap below the requested limit. Both payment rows
// appear on page two so stopping at the first short page breaks the picker.
const dictionaryRows = {
  sys_dict_type: [
    { id: 'fixture-type', code: 'auditOnly', name: '测试类型', status: '1', node_type: 'dictionary', sort: 1 },
    { id: 'payment-audit', code: 'tmsCashPaymentMethod', name: '支付方式', status: '1', node_type: 'dictionary', sort: 1 },
    { id: 'vehicle-status', code: 'vehicleOperationStatus', name: '运营状态', status: '1', node_type: 'dictionary', sort: 2 },
  ],
  sys_dictionary: [
    { id: 'fixture-entry', type_id: 'fixture-type', value: 'cash', label: '其他类型', status: '1', sort: 1 },
    { id: 'payment-cash', type_id: 'payment-audit', value: 'cash', label: '现金', status: '1', sort: 1 },
    { id: 'vehicle-operating', type_id: 'vehicle-status', value: 'active', label: '营运', status: '1', sort: 1 },
  ],
}

export async function useAuditFixture(context, base) {
  if (!fixtureMode) return

  const origin = new URL(base).origin
  if (process.env.TMS_AUDIT_BUILD) {
    const root = resolve(process.env.TMS_AUDIT_BUILD)
    await context.route(url => url.origin === origin, async route => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname)
      const asset = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path))
      const name = relative(root, asset)
      if (isAbsolute(name) || name.split(/[\\/]/)[0] === '..') return route.abort()
      try { await route.fulfill({ path: asset }) }
      catch { await route.fulfill({ status: 404 }) }
    })
  }
  const empty = process.env.TMS_AUDIT_STATE === 'empty'
  const dense = process.env.TMS_AUDIT_PHASE === 'dense' || process.env.TMS_AUDIT_STATE === 'dense'
  const lifecycle = process.env.TMS_AUDIT_PHASE === 'mutations'
  const drafts = process.env.TMS_AUDIT_STATE === 'drafts'
  const testFilters = process.env.TMS_AUDIT_PHASE === 'filters'
  const detailStatus = process.env.TMS_AUDIT_DETAIL_STATUS || (process.env.TMS_AUDIT_PHASE === 'focus' || drafts ? 'unloading' : 'accepted')
  let failNextList = process.env.TMS_AUDIT_STATE === 'retry'
  let failCompletedFilter = false
  let certificationRequests = 0
  let failUnloadingWeight = process.env.TMS_AUDIT_STATE === 'weighbridge-partial'
  const acceptReadbackMode = process.env.TMS_AUDIT_STATE
  const delayDetailAfterAccept = ['accept-readback', 'accept-readback-stale'].includes(acceptReadbackMode)
  let delayedAcceptReadId
  let failCancellation = process.env.TMS_AUDIT_STATE === 'cancel-recovery'
  let failCancelledDetail = process.env.TMS_AUDIT_STATE === 'cancel-recovery'
  const certificationExempt = process.env.TMS_AUDIT_STATE === 'certification-exempt'
  const proof = `${origin}/__tms-audit__/image.svg`
  const driver = { id: 'driver-audit', driverName: '陈师傅', phone: '13100000003', idCardNo: '420100000000000012', licenseType: 'A1' }
  const carrier = { id: 'carrier-audit', companyName: '华中联运测试车队' }
  const vehicle = { id: 'vehicle-audit', plateNo: '鄂 A·90836', brandModel: '东风天龙', approvedLoadMass: 33000, overallLength: 9600, operationStatus: 'active', auditStatus: 'approved', drivingLicenseFrontUrl: 'tenant/user/front.webp', drivingLicenseBackUrl: 'tenant/user/back.jpg', operationLicenseUrl: 'tenant/user/permit.png' }
  const issued = new Set()
  const vehicleState = process.env.TMS_AUDIT_STATE
  if (vehicleState === 'legacy') Object.assign(vehicle, { drivingLicenseFrontUrl: proof, drivingLicenseBackUrl: null, operationLicenseUrl: proof })
  if (vehicleState === 'minimal') Object.assign(vehicle, { brandModel: null, approvedLoadMass: null, overallLength: null, drivingLicenseFrontUrl: null, operationLicenseUrl: null })
  let denyDocument = vehicleState === 'documents-retry'
  let expiredDocument = denyDocument
  const orders = [
    { id: mainId, waybillNo: 'YD20261116001', status: lifecycle ? 'pending' : detailStatus },
    { id: pendingId, waybillNo: 'YD20261116002', status: 'pending' },
    { id: completedId, waybillNo: 'YD20261116003', status: 'completed' },
  ].map(order => ({ ...routeDetails, ...order, tenantId: 'tenant-audit', vehicle, driver, carrier }))
  const expenseOcr = process.env.TMS_AUDIT_PHASE === 'expense-ocr'
  const expenseRecord = { id: 'expense-1', costNo: 'BX20261116001', expenseItemId: 'item-1', expenseItemName: '高速通行费', amount: 240.5, occurredOn: '2026-11-16', auditStatus: lifecycle || expenseOcr ? 'rejected' : 'pending_review', settlementStatus: 'unsettled', attachments: [proof] }
  const expenseRecords = [expenseRecord]
  if (dense) {
    Object.assign(vehicle, { brandModel: '长途重型牵引车 DX-ROADMASTER-LONG-CHASSIS-2026-SPECIAL', plateNo: '鄂 A·90836' })
    Object.assign(orders[0], {
      senderAddress: '武汉市东西湖区临空港大道 88 号综合物流园一期北侧车辆通道，经二号闸机进入五号仓后门装卸平台',
      receiverAddress: '杭州市钱塘区江东一路 168 号东区货运枢纽三号门，沿内部道路行驶至二期钢结构仓库的 B-17 卸货平台',
      fromStationName: '武汉东西湖保税综合物流运营中心装货站', toStationName: '杭州钱塘国际仓储配送服务中心卸货站',
    })
    Object.assign(expenseRecord, {
      expenseItemName: '跨省高速通行与临时道路通行服务费用', amount: 120054.8, auditStatus: 'rejected',
      submittedAt: date, costNo: 'BX20261116001-REIMBURSEMENT-LOGISTICS-0123456789',
      reviewRemark: '收费站抵扣信息未显示完整，请补充包含发票号码、车辆信息、收费区间及付款方名称的完整票据。',
      attachments: Array.from({ length: 5 }, (_, index) => `${proof}?expense=${index + 1}`),
    })
    for (let index = 1; index < 15; index += 1) {
      orders.push({ ...orders[0], id: `audit-long-list-${index}`, waybillNo: `YD202611169${String(index).padStart(2, '0')}` })
    }
  }
  if (process.env.TMS_AUDIT_PHASE === 'road' || process.env.TMS_AUDIT_STATE === 'road') {
    Object.assign(orders[0], {
      status: 'unloading', waybillNo: 'YD2026110600000185', originCity: '平顶山', destinationCity: '六安',
      fromStationName: '平顶山装货站', toStationName: '六安钢铁卸货区', shipperAddress: '平顶山市装货站一号门',
      receiverAddress: '安徽省六安市霍邱县高塘镇发电南路六安钢铁控股集团有限公司',
      cargoName: '3号主焦煤', cargoQuantity: 30, cargoWeightTon: 200, remainingDistanceKm: 340.4,
      estimatedDurationMin: 340, plannedLoadTime: '2026-11-06T08:00:00+08:00', plannedUnloadTime: '2026-11-07T08:00:00+08:00',
      routePoints: [],
    })
    Object.assign(orders[1], {
      waybillNo: 'YD202612-002-01', originCity: '梁北矿', destinationCity: '六安', fromStationName: '梁北矿',
      shipperAddress: '梁北矿装货区', receiverAddress: '六安钢铁卸货区', toStationName: '六安钢铁卸货区',
      cargoName: '铝合金微孔板吊顶600×600×0.9mm', cargoQuantity: 1, cargoWeightTon: 0.01, estimatedDurationMin: 303,
      routePoints: [],
    })
    for (let index = 1; index <= 24; index += 1) {
      orders.push({ ...orders[1], id: `audit-road-${index}`, waybillNo: `YD202612-001-${String(index).padStart(2, '0')}`,
        originCity: '平顶山', fromStationName: '平顶山', shipperAddress: '平顶山装货站', estimatedDurationMin: 340 })
    }
  }
  const cargoCompleted = new Set()
  const cargoCheckedIn = new Set()
  const illustration = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220" viewBox="0 0 360 220"><rect width="360" height="220" fill="#dfe9e8"/><rect x="25" y="30" width="310" height="160" rx="18" fill="#fff"/><path d="M56 81h151M56 112h228M56 143h181" stroke="#78a5a0" stroke-width="8" stroke-linecap="round"/><circle cx="289" cy="83" r="17" fill="#18746a"/></svg>'

  const user = { id: 'audit-user', user_metadata: { mobile_appearance_v1: 'auto' } }
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/__tms-audit__/image.svg') {
      return route.fulfill({ contentType: 'image/svg+xml', body: illustration })
    }
    if (url.origin === origin) return route.fallback()
    // The uni-app navigation shadow is normally fetched from the DCloud CDN.
    if (url.href === 'https://cdn.dcloud.net.cn/img/shadow-grey.png') {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    }
    if ((url.origin === 'https://tongji-collector.dcloud.net.cn' && url.pathname === '/WebTrack.gif') ||
        (url.origin === 'https://tongji.dcloud.io' && url.pathname === '/uni/stat')) {
      return route.fulfill({ status: 204, body: '' })
    }
    if (!/^\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)) return route.abort()

    const method = request.method()
    const headers = {
      'access-control-allow-origin': origin,
      'access-control-allow-headers': request.headers()['access-control-request-headers'] || 'apikey, authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    }
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.pathname === '/auth/v1/user') {
      if (method === 'PUT') {
        const mode = request.postDataJSON()?.data?.mobile_appearance_v1
        if (!['auto', 'light', 'dark'].includes(mode)) return route.fulfill({ status: 422, headers })
        user.user_metadata.mobile_appearance_v1 = mode
      }
      return route.fulfill({ headers, json: user })
    }
    const certificate = '/storage/v1/object/sign/vms-vehicle-private/tenant/user/'
    if (url.pathname.startsWith(certificate)) {
      const file = url.pathname.slice(certificate.length)
      if (!['front.webp', 'back.jpg', 'permit.png'].includes(file)) return route.fulfill({ status: 404, headers })
      if (method === 'POST') {
        if (request.headers().authorization !== 'Bearer fixture-token' || request.postDataJSON()?.expiresIn !== 300)
          return route.fulfill({ status: 401, headers })
        if (denyDocument && file === 'permit.png') {
          denyDocument = false
          return route.fulfill({ status: 403, headers, json: { message: 'not permitted' } })
        }
        const signedURL = url.pathname.slice('/storage/v1'.length) + '?token=sample-' + issued.size
        issued.add('/storage/v1' + signedURL)
        return route.fulfill({ headers, json: { signedURL } })
      }
      if (!issued.has(url.pathname + url.search) || (expiredDocument && file === 'permit.png')) {
        expiredDocument = false
        return route.fulfill({ status: 403, headers })
      }
      const label = { 'front.webp': '行驶证正面', 'back.jpg': '行驶证背面', 'permit.png': '运输证' }[file]
      const body = illustration.replace('</svg>', '<text x="180" y="180" text-anchor="middle" font-size="18" fill="#17463b">' + label + ' · 测试样例</text></svg>')
      return route.fulfill({ headers, contentType: 'image/svg+xml', body })
    }
    if (url.pathname.startsWith('/storage/v1/') && method === 'GET') {
      return route.fulfill({ headers, contentType: 'image/svg+xml', body: illustration })
    }

    const operation = url.pathname.split('/').at(-1)
    const input = method === 'POST' && request.headers()['content-type']?.includes('application/json')
      ? request.postDataJSON() || {} : {}
    const order = orders.find(item => item.id === input.p_waybill_id) || orders[0]
    const execution = {
      waybillId: order.id, waybillStatus: order.status, loadingStatus: 'completed', unloadingStatus: !lifecycle || cargoCompleted.has('unloading') ? 'completed' : undefined,
      canAccept: true, canDepart: true, canArrive: true, canUnload: true, canSign: true, canComplete: true, canCancel: true,
      record: { departureTime: date, departureOdometerKm: 72400, departurePhotoUrls: [proof], returnTime: date, returnOdometerKm: 73124, returnPhotoUrls: [proof], receiptUrls: lifecycle ? [proof] : [], signatureUrls: lifecycle ? [proof] : [] },
    }
    if (drafts) {
      execution.record.receiptUrls = [proof]
      execution.record.signatureUrls = [proof]
    }
    const cargoOperation = {
      waybillId: order.id, waybillStatus: order.status, operationType: input.p_operation_type, radiusM: 1200,
      centerLongitude: 114.18, centerLatitude: 30.61, canManage: true, geofenceEnabled: true,
      operation: { id: 'operation-audit', operationStatus: (!lifecycle && !drafts) || cargoCompleted.has(input.p_operation_type) ? 'completed' : 'checked_in', completedAt: !lifecycle && !drafts ? date : undefined, checkinTime: date, distanceM: 30, insideGeofence: true,
        checkinMode: 'manual', weightTon: 18.4, grossWeightTon: 33.4, tareWeightTon: 15,
        photoUrls: [proof], weighbridgeTicketUrls: [proof] },
    }
    const updateOrder = status => ({ ...execution, waybillStatus: order.status = status })
    const invalidMutation = () => route.fulfill({ status: 422, headers, json: { message: '测试资料记录无效' } })

    let data
    switch (operation) {
      case 'tms_get_driver_mobile_exception_workspace':
        data = { records: [], waybills: orders.map(({ id, waybillNo }) => ({ id, waybillNo })) }
        break
      case 'tms_get_driver_mobile_appointment_context':
        data = { records: [], eligibleWaybills: orders.map(({ id, waybillNo }) => ({ id, waybillNo, plateNo: vehicle.plateNo, station: routeDetails.fromStationName })), hasMore: false }
        break
      case 'check_user_status':
        data = { allowed: true }
        break
      case 'driver-auth':
      case 'token':
        data = { access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_in: 3600, user }
        break
      case 'logout': return route.fulfill({ status: 204, headers })
      case 'sys_dict_type':
      case 'sys_dictionary': {
        const offset = Number(url.searchParams.get('offset') || 0)
        data = dictionaryRows[operation].slice(offset, offset + 1)
        break
      }
      case 'tms_get_driver_mobile_profile':
        data = { driver, carrier, vehicle: empty ? null : vehicle, completedCount: empty ? 0 : 1, totalMileageKm: empty ? 0 : 86.5, rating: 4.8 }
        break
      case 'tms_get_driver_mobile_certification':
        if (process.env.TMS_AUDIT_PHASE === 'services') certificationRequests++
        if (certificationRequests === 1 || certificationRequests === 4) {
          return route.fulfill({ status: 503, headers, json: { message: '认证服务暂时不可用' } })
        }
        data = { required: !certificationExempt, certified: certificationExempt, reason: certificationExempt ? '' : '身份证、驾驶证和从业资格证尚未全部审核通过', reviewedAt: null, identityStatus: 'verified', licenseStatus: 'verified', qualificationStatus: 'unverified' }
        if (certificationRequests === 3) Object.assign(data, { qualificationStatus: 'pending', reason: null })
        if (certificationRequests === 5) Object.assign(data, {
          qualificationStatus: 'rejected', licenseStatus: 'revoked',
          reason: '驾驶证已撤销，从业资格证照片有效期不清晰。请联系车队管理员核对驾驶证状态，补充清晰完整的从业资格证照片后重新审核。',
        })
        if (certificationRequests >= 6) Object.assign(data, { qualificationStatus: 'verified', certified: true, reason: null })
        break
      case 'tms_list_driver_mobile_waybills':
        if (testFilters && input.p_group === 'pending') {
          failCompletedFilter = true
          await new Promise(resolve => setTimeout(resolve, 800))
        }
        if (failCompletedFilter && input.p_group === 'completed' && input.p_limit == null) {
          failCompletedFilter = false
          return route.fulfill({ status: 503, headers, json: { message: '已完成任务同步失败，请重试' } })
        }
        if (failNextList && input.p_group === 'all') {
          failNextList = false
          return route.fulfill({ status: 503, headers, json: { message: '测试同步中断' } })
        }
        data = empty ? [] : orders.filter(item => input.p_group === 'pending' ? item.status === 'pending'
          : input.p_group === 'completed' ? item.status === 'completed'
            : input.p_group === 'active' ? !['pending', 'completed'].includes(item.status) : true)
        break
      case 'tms_get_driver_mobile_waybill':
        if (delayedAcceptReadId === order.id) {
          delayedAcceptReadId = undefined
          if (acceptReadbackMode === 'accept-readback') {
            return route.fulfill({ status: 503, headers, json: { message: '详情同步暂不可用，请重新加载。' } })
          }
          data = { ...order, status: 'pending' }
          break
        }
        if (failCancelledDetail && order.status === 'cancelled') {
          failCancelledDetail = false
          return route.fulfill({ status: 503, headers, json: { message: '取消已提交，测试状态暂不可读' } })
        }
        data = order
        break
      case 'tms_get_waybill_execution_context': data = execution; break
      case 'tms_accept_assigned_waybill':
        if (delayDetailAfterAccept && (input.p_waybill_id !== order.id || order.status !== 'pending')) return invalidMutation()
        data = updateOrder('accepted')
        if (delayDetailAfterAccept) delayedAcceptReadId = order.id
        break
      case 'tms_cancel_assigned_waybill':
        if (input.p_waybill_id !== order.id || order.status !== 'accepted' || typeof input.p_reason !== 'string' || input.p_reason.trim().length < 4) return invalidMutation()
        if (failCancellation) {
          failCancellation = false
          return route.fulfill({ status: 503, headers, json: { message: '取消暂时失败，请稍后重试。' } })
        }
        data = updateOrder('cancelled')
        break
      case 'tms_record_waybill_departure':
        if (!input.p_departure_time || !input.p_photo_urls?.length || typeof input.p_odometer_km !== 'number') return invalidMutation()
        data = updateOrder('transporting')
        break
      case 'tms_sign_waybill':
        if (!input.p_signed_at || !input.p_signer_name?.trim() || !input.p_receipt_urls?.length || !input.p_signature_urls?.length) return invalidMutation()
        data = updateOrder('signed')
        break
      case 'tms_complete_waybill_execution':
        if (!input.p_return_time || !input.p_photo_urls?.length || typeof input.p_return_odometer_km !== 'number') return invalidMutation()
        data = updateOrder('completed')
        break
      case 'tms_list_driver_mobile_waybill_events':
        data = [{ id: 'event-audit', waybillId: order.id, eventType: 'accepted', operatorName: driver.driverName, eventTime: date }]
        if (dense) data.push(
          { id: 'event-loaded', waybillId: order.id, eventType: 'loaded', eventTime: '2026-11-15T08:20:00+08:00', createTime: '2026-11-15T09:40:00+08:00', operatorName: '物流中心联合调度作业组', locationText: order.shipperAddress, remark: '箱货外包装已逐件核验，重件放置在车辆中部，请在到货台查验签收件数量。', payload: { source: 'driver', weightTon: 18.4, grossWeightTon: 33.4, tareWeightTon: 15, photoCount: 5, ticketCount: 3 } },
          { id: 'event-update', waybillId: order.id, eventType: 'status_changed' },
        )
        break
      case 'tms_list_driver_mobile_waybill_proofs':
        data = vehicleState === 'no-proofs' ? [] : [{ id: 'proof-1', waybillId: order.id, proofType: 'pickup_photo', fileUrl: proof }, { id: 'proof-2', waybillId: order.id, proofType: 'receipt', fileUrl: `${proof}?receipt` }]
        break
      case 'tms_get_waybill_cargo_operation_context':
        if (failUnloadingWeight && input.p_operation_type === 'unloading') {
          failUnloadingWeight = false
          return route.fulfill({ status: 503, headers, json: { message: '卸货过磅资料暂时不可用' } })
        }
        data = lifecycle && !cargoCheckedIn.has(input.p_operation_type) ? { ...cargoOperation, operation: null } : cargoOperation
        break
      case 'tms_check_in_waybill_cargo_operation':
        if (typeof input.p_longitude !== 'number' || typeof input.p_latitude !== 'number') return invalidMutation()
        cargoCheckedIn.add(input.p_operation_type)
        if (input.p_operation_type === 'unloading') order.status = 'unloading'
        data = { ...cargoOperation, waybillStatus: order.status }
        break
      case 'tms_complete_waybill_cargo_operation':
        if (!(input.p_weight_ton > 0) || !input.p_photo_urls?.length || !input.p_weighbridge_ticket_urls?.length) return invalidMutation()
        cargoCompleted.add(input.p_operation_type)
        order.status = input.p_operation_type
        data = { ...cargoOperation, waybillStatus: order.status, operation: { ...cargoOperation.operation, operationStatus: 'completed' } }
        break
      case 'tms_get_driver_waybill_expense_context':
        data = {
          waybill: order, canReport: true,
          expenseItems: [
            { id: 'item-1', itemCode: 'toll', itemName: '高速通行费', parentName: '运输费用' },
            ...(process.env.TMS_AUDIT_EXPENSE_SEARCH === '1'
              ? ['信息费','技术服务费','维修保养','过路费','能源费','充电费','加气费','其他运输费用','燃油费','其他费用'].map((itemName,i) => ({
                id:'item-'+(i+2), itemCode:'expense-'+i, itemName, parentName:'运输成本'
              }))
              : []),
          ],
          records: empty ? [] : expenseRecords,
          stats: { reportCount: empty ? 0 : expenseRecords.length, totalAmount: empty ? 0 : expenseRecords.reduce((sum, entry) => sum + entry.amount, 0), pendingCount: empty ? 0 : expenseRecords.filter(entry => entry.auditStatus === 'pending_review').length, approvedAmount: 0 },
        }
        break
      case 'tms_submit_driver_waybill_expense': {
        if (!(input.p_amount > 0) || !input.p_idempotency_key || !input.p_attachments?.length) return invalidMutation()
        const record = input.p_cost_id
          ? expenseRecords.find(item => item.id === input.p_cost_id)
          : { ...expenseRecord, id: 'expense-new', costNo: 'BX20261116002' }
        if (!record) return invalidMutation()
        Object.assign(record, { amount: input.p_amount, auditStatus: 'pending_review', submittedAt: date, attachments: input.p_attachments })
        if (!input.p_cost_id) expenseRecords.push(record)
        data = record.id
        break
      }
      case 'get_effective_ai_feature_configs':
        data = [{ feature: 'waybill_expense_ocr', enabled: expenseOcr }]
        break
      case 'ai-waybill-expense-ocr':
        data = {
          confidence: 0.98, summary: '高速通行费 278.00 元，收费站出具电子凭证。', warnings: [],
          expense: { amount: 278, occurredOn: '2026-11-15', invoiceNo: '29181233', paymentChannel: '现金', providerName: '武汉东收费站' },
        }
        break
      default: data = []
    }
    return route.fulfill({ status: 200, headers, json: data })
  })
}
