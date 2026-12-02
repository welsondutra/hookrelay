import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('delivery_attempts')
@Index('IDX_delivery_attempts_delivery', ['deliveryId', 'attemptNumber'])
export class DeliveryAttempt {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  deliveryId!: string;

  /** 1 for the first request, 2 for the first retry, and so on. */
  @Column({ type: 'int' })
  attemptNumber!: number;

  @Column({ type: 'boolean' })
  succeeded!: boolean;

  @Column({ type: 'int', nullable: true })
  statusCode!: number | null;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @Column({ type: 'int' })
  durationMs!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
