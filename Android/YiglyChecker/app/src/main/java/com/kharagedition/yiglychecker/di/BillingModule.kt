package com.kharagedition.yiglychecker.di

import com.kharagedition.yiglychecker.data.billing.BillingGateway
import com.kharagedition.yiglychecker.data.billing.PlayBillingGateway
import com.kharagedition.yiglychecker.data.billing.PremiumPurchases
import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
import com.kharagedition.yiglychecker.data.referral.AndroidDeviceId
import com.kharagedition.yiglychecker.data.referral.DeviceId
import com.kharagedition.yiglychecker.data.referral.InstallReferrerSource
import com.kharagedition.yiglychecker.data.referral.PendingInviteStore
import com.kharagedition.yiglychecker.data.referral.PlayInstallReferrer
import com.kharagedition.yiglychecker.data.referral.PrefsPendingInviteStore
import com.kharagedition.yiglychecker.data.referral.ReferralRepository
import com.kharagedition.yiglychecker.data.referral.ReferralSource
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

/** Google Play Billing for Premium (docs/billing/PLAY-BILLING-POLICY.md). */
@Module
@InstallIn(SingletonComponent::class)
abstract class BillingModule {
    @Binds
    abstract fun bindBillingGateway(impl: PlayBillingGateway): BillingGateway

    @Binds
    abstract fun bindPurchaseVerifier(impl: PremiumPurchases): PurchaseVerifier

    // Invite a friend (docs/billing/REFERRAL.md).
    @Binds
    abstract fun bindReferralSource(impl: ReferralRepository): ReferralSource

    @Binds
    abstract fun bindDeviceId(impl: AndroidDeviceId): DeviceId

    @Binds
    abstract fun bindInstallReferrer(impl: PlayInstallReferrer): InstallReferrerSource

    @Binds
    abstract fun bindPendingInviteStore(impl: PrefsPendingInviteStore): PendingInviteStore
}
