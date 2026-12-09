package com.kharagedition.yiglychecker.di

import com.kharagedition.yiglychecker.data.billing.BillingGateway
import com.kharagedition.yiglychecker.data.billing.PlayBillingGateway
import com.kharagedition.yiglychecker.data.billing.PremiumPurchases
import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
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
}
