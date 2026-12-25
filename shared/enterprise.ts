import type {Base} from './model.ts'
import {respectRule} from './customerPolicy.ts'

export interface Knowledge extends Base {
  brand:string;business:string;customers:string;principles:string
}

// One editable profile per workspace. The amounts describe current practice,
// never a listing's ownership, a buyer's budget or an allocation rule.
export const defaultKnowledge:Knowledge={
  id:'research',updatedAt:0,createdAt:0,creator:'system',brand:'美号网',
  business:[
    '美号网经营中高端手机靓号，面向终端买家。与各地靓号同行及渠道商合作是整合全国号码资源、承接订单的经营策略，合作方不属于营销目标客户。工作台现阶段只研究手机号码，不涉及汽车、车牌、跨品类数字搭配及其他资产业务。',
    '5 万元及以上是重点自营和终端零售方向。3 万元以内的订单成交相对频繁，主要通过同行资源代卖，以减少自有库存和养号成本。2 万元左右的号码是日常走量的一个例子。3 万至 5 万元承接不同预算与升级需求，具体经营定位待确认。',
    '数十万至数百万元的顶级资源成交频率较低，可能占用较多资金，也有较高的单笔收益潜力和品牌展示价值。经营决策综合考虑单笔盈利、资金占用、库存管理成本、客户价值与品牌定位。'
  ].join('\n'),
  customers:[
    '只面向为自己、所在企业或礼赠对象选购手机靓号的终端客户，包括高净值人士及企业家、大中小企业主、创业者、高端商务人士、高收入人群、靓号爱好者、已有靓号的升级客户，以及有特殊数字偏好、纪念或礼赠需求的客户。',
    '终端选购关注号码的独特性与可替代性、身份表达与个人品位、商务形象与社交辨识度、数字文化、消费升级和情感意义。高价值交易还需关注企业信誉、付款安全和过户条件。'
  ].join('\n'),
  principles:[
    '均衡关注不同价格、等级和号型，兼顾日常销售转化、高价值客户获取、品牌建设与全国资源实力展示。价格区间仅供参考，不设固定营销比例。库存数量不代表销售优先级，按真实成交、经营收益和库存数据校准。',
    '区分标价、实际售价与客户预算。5 万元和 5A 是不同概念，价格和等级分别按商品资料核实。不凭 A 数或标价推断客户职业、客户价值、经营归属或销售渠道。购买动机是待验证的假设。套餐、月租和低消只作条件核对。',
    '保持中高端品牌调性，核实稀缺性与交易条件，不虚构成交、承诺收益或保证过户。'+respectRule
  ].join('\n')
}
export const knowledgeLabels={brand:'企业名称',business:'企业定位与经营策略',customers:'目标客户与购买动机',principles:'研究原则与判断依据'}
export const enterpriseIntro={
  title:'美号网 · 对外介绍',
  description:'美号网专注于中高端手机靓号，整合全国号码资源，与各地同行及渠道商合作。为客户提供商务选号、号码升级、个性数字和纪念礼赠等选购咨询，协助核实号码资料与交易条件。'
}
