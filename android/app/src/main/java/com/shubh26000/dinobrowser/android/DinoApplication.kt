package com.shubh26000.dinobrowser.android

import android.app.Application
import android.content.Context
import com.shubh26000.dinobrowser.data.BrowserRepository
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.HiltAndroidApp
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@HiltAndroidApp
class DinoApplication : Application()

@Module
@InstallIn(SingletonComponent::class)
object LibraryModule {
    @Provides
    @Singleton
    fun repository(@ApplicationContext context: Context) = BrowserRepository(context)
}
