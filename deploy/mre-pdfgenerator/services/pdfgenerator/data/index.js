// Vermieter Cockpit overlay (issue #396, backlog VC-X-82; docs/development/betrieb.md §11.7): this file is
// services/pdfgenerator/data/index.js of MicroRealEstate 479d0ad703436071b64dfdf4e48321c121d8efb5 (the pinned image),
// changed only so that the tenant is read by its id AND the realm the route authorized (params.realmId, set by
// routes/documents.js): a tenant id of another realm finds nothing, and a request without a realm (realmId undefined)
// matches no tenant, because the driver sends it as null.
// This is our own change against the MIT-licensed base 479d0ad. The problem was reported upstream as
// microrealestate/microrealestate#273, named here only as the place it was found; no code of MRE 1.x is used (it is
// under another licence, docs/development/betrieb.md §11.7). deploy/mre-pdfgenerator/realm-396.patch holds the change;
// .github/scripts/mre-overlay-check.sh checks it reproduces this file from the original. The overlay stays as long as
// 479d0ad is the base (VC-X-06: MRE 1.x is excluded).
// VC-X-93 (deploy/mre-pdfgenerator/vcx93-pdf-route.patch): the file name of the document keeps only letters, digits,
// dot, underscore, hyphen and space of the tenant's name and the term, and must be a plain file name.
import { Collections, logger } from '@microrealestate/common';
import moment from 'moment';
import path from 'path';

export async function getRentsData(params) {
  const { id: tenantId, term } = params;

  let dbTenant;
  try {
    dbTenant = await Collections.Tenant.findOne({ _id: tenantId, realmId: params.realmId })
      .populate('realmId')
      .populate('leaseId')
      .populate('properties.propertyId');
  } catch (error) {
    logger.error(error);
  }
  if (!dbTenant) {
    throw new Error(`tenant ${tenantId} not found`);
  }

  const landlord = dbTenant.realmId;
  landlord.name =
    (landlord.isCompany
      ? landlord.companyInfo?.name
      : landlord.contacts?.[0]?.name) || '';
  landlord.hasCompanyInfo = !!landlord.companyInfo;
  landlord.hasBankInfo = !!landlord.bankInfo;
  landlord.hasAddress = !!landlord.addresses?.length;
  landlord.hasContact = !!landlord.contacts?.length;

  let rents = [];
  if (dbTenant.rents.length) {
    rents = dbTenant.rents
      .filter((rent) => String(rent.term).startsWith(term))
      .map((rent) => ({
        ...rent,
        period: rent.term,
        billingReference: `${moment(rent.term, 'YYYYMMDDHH').format('MM_YY_')}${
          dbTenant.reference
        }`,
        total: {
          ...rent.total,
          payment: rent.total.payment || 0,
          subTotal:
            rent.total.preTaxAmount +
            rent.total.charges -
            rent.total.discount +
            rent.total.debts,
          newBalance: rent.total.grandTotal - rent.total.payment
        }
      }));
  }

  const tenant = {
    name: dbTenant.isCompany ? dbTenant.company : dbTenant.name,
    isCompany: dbTenant.isCompany,
    companyInfo: {
      name: dbTenant.company,
      capital: dbTenant.capital,
      ein: dbTenant.siret,
      dos: dbTenant.rcs,
      vatNumber: dbTenant.vatNumber,
      legalRepresentative: dbTenant.manager
    },
    addresses: [
      {
        street1: dbTenant.street1,
        street2: dbTenant.street2,
        city: dbTenant.city,
        state: dbTenant.state,
        country: dbTenant.country
      }
    ],
    contract: {
      name: dbTenant.contract,
      lease: dbTenant.leaseId,
      beginDate: dbTenant.beginDate,
      endDate: dbTenant.endDate,
      properties: dbTenant.properties.reduce((acc, { propertyId }) => {
        acc.push(propertyId);
        return acc;
      }, [])
    },
    rents
  };
  if (dbTenant.terminationDate) {
    tenant.contract.terminationDate = dbTenant.terminationDate;
  }

  // VC-X-93: a plain file name, whatever the tenant is called
  const fileName = `${dbTenant.name}-${term}`.replace(/[^A-Za-z0-9._ -]/g, '_').replace(/\.\./g, '_');
  if (path.basename(fileName) !== fileName) {
    throw new Error('invalid file name');
  }

  return {
    fileName,
    tenant,
    landlord
  };
}

export function avoidWeekend(aMoment) {
  const day = aMoment.isoWeekday();
  if (day === 6) {
    // if saturday shift the due date to friday
    aMoment.subtract(1, 'days');
  } else if (day === 7) {
    // if sunday shift the due date to friday
    aMoment.subtract(2, 'days');
  }
  return aMoment;
}
